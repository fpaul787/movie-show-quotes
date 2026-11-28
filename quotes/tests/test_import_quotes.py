import tempfile
from http.client import IncompleteRead
from io import StringIO
from pathlib import Path
from unittest.mock import patch
from urllib.error import URLError

from django.core.management import CommandError, call_command
from django.test import TestCase

from ..models import Character, Media, Quote

HEADER = "title,media_type,release_year,character,text,language,tags\n"
ROWS = (
    'Casablanca,MOVIE,1942,Rick Blaine,"Here\'s looking at you, kid.",en,afi-100;Classic\n'
    "Casablanca,MOVIE,1942,Rick Blaine,We'll always have Paris.,en,afi-100\n"
    "Love Story,movie,1970,,Love means never having to say you're sorry.,en,afi-100\n"
)

# A trimmed copy of the Wikipedia table, with the markup the parser must handle.
AFI_WIKITEXT = """Intro text.<ref>{{cite web |url=https://example.com |title=x}}</ref>
{| class="wikitable sortable"
!Rank
!Quotation
!Character
!Actor/Actress
!Film
!Year
|-
|2
| "I'm gonna make him an offer he can't refuse."
|[[Vito Corleone]]
|[[Marlon Brando]]
| ''{{sortname|The|Godfather|The Godfather}}''
|1972
|-
|5
| "Here's looking at you, kid."{{efn|A footnote.}}<ref>Multi-line
reference.</ref>
|Rick Blaine
|[[Humphrey Bogart]]
| ''[[Casablanca (film)|Casablanca]]''
|1942
|-
|13
| "Love means never having to say you're sorry."
|Jennifer Cavalleri,<br>Oliver Barrett IV
|[[Ali MacGraw]]<br>[[Ryan O'Neal]]
| ''[[Love Story (1970 film)|Love Story]]''
|1970
|}
"""


class ImportQuotesTests(TestCase):
    def write_csv(self, content):
        tmp = tempfile.NamedTemporaryFile(
            "w", suffix=".csv", delete=False, encoding="utf-8", newline=""
        )
        tmp.write(content)
        tmp.close()
        self.addCleanup(Path(tmp.name).unlink)
        return tmp.name

    def run_import(self, path, *args):
        out = StringIO()
        call_command("import_quotes", path, *args, stdout=out)
        return out.getvalue()

    def test_import_is_idempotent(self):
        path = self.write_csv(HEADER + ROWS)
        self.run_import(path)
        self.assertEqual(Media.objects.count(), 2)
        self.assertEqual(Character.objects.count(), 1)
        self.assertEqual(Quote.objects.count(), 3)

        quote = Quote.objects.get(text__startswith="Here's looking")
        self.assertEqual(quote.character.name, "Rick Blaine")
        self.assertEqual(quote.tags, ["afi-100", "classic"])
        self.assertIsNone(Quote.objects.get(media__title="Love Story").character)

        output = self.run_import(path)
        self.assertEqual(Quote.objects.count(), 3)
        self.assertIn("skipped 3 duplicate quotes", output)

    def test_skipped_duplicate_creates_no_character(self):
        self.run_import(self.write_csv(HEADER + ROWS))
        # Same Love Story quote, now with a character filled in.
        path = self.write_csv(
            HEADER + "Love Story,MOVIE,1970,Oliver Barrett IV,"
            "Love means never having to say you're sorry.,en,afi-100\n"
        )
        output = self.run_import(path)
        self.assertIn("Created 0 media, 0 characters, 0 quotes; skipped 1", output)
        self.assertFalse(Character.objects.filter(name="Oliver Barrett IV").exists())

    def test_reuses_existing_media(self):
        Media.objects.create(title="Casablanca", media_type="MOVIE", release_year=1942)
        self.run_import(self.write_csv(HEADER + ROWS))
        self.assertEqual(Media.objects.filter(title="Casablanca").count(), 1)

    def test_dry_run_writes_nothing(self):
        output = self.run_import(self.write_csv(HEADER + ROWS), "--dry-run")
        self.assertIn("Would create 2 media", output)
        self.assertFalse(Media.objects.exists())
        self.assertFalse(Quote.objects.exists())

    def test_import_afi_from_saved_wikitext(self):
        path = self.write_csv(AFI_WIKITEXT)
        call_command("import_afi", "--wikitext", path, stdout=StringIO(), stderr=StringIO())

        godfather = Quote.objects.get(media__title="The Godfather")
        self.assertEqual(godfather.text, "I'm gonna make him an offer he can't refuse.")
        self.assertEqual(godfather.character.name, "Vito Corleone")
        self.assertEqual(godfather.tags, ["afi-100"])
        casablanca = Quote.objects.get(media__title="Casablanca")
        self.assertEqual(casablanca.text, "Here's looking at you, kid.")
        love_story = Quote.objects.get(media__title="Love Story")
        self.assertIsNone(love_story.character)

        out = StringIO()
        call_command("import_afi", "--wikitext", path, stdout=out, stderr=StringIO())
        self.assertEqual(Quote.objects.count(), 3)
        self.assertIn("skipped 3 duplicate quotes", out.getvalue())

    def test_values_outside_model_field_limits_are_reported(self):
        long_name = "x" * 256
        path = self.write_csv(
            HEADER
            + "Negative,MOVIE,-1,,Text.,en,\n"
            + "Too Late,MOVIE,40000,,Text.,en,\n"
            + f"{long_name},MOVIE,2000,,Text.,en,\n"
            + f"Long Character,MOVIE,2000,{long_name},Text.,en,\n"
        )
        with self.assertRaises(CommandError) as ctx:
            self.run_import(path)
        message = str(ctx.exception)
        for line in ("line 2: release_year", "line 3: release_year", "line 4: title", "line 5: character"):
            self.assertIn(line, message)
        self.assertFalse(Media.objects.exists())

    def test_import_afi_fetch_failures_are_command_errors(self):
        failures = (
            TimeoutError("timed out"),  # read timeout: not wrapped in URLError
            ConnectionResetError("reset"),
            URLError("no route"),
            IncompleteRead(b""),
        )
        for error in failures:
            with self.subTest(error=type(error).__name__):
                with patch("quotes.sources.afi.fetch_wikitext", side_effect=error):
                    with self.assertRaisesMessage(CommandError, "Could not fetch"):
                        call_command("import_afi", stdout=StringIO(), stderr=StringIO())
        self.assertFalse(Quote.objects.exists())

    def test_invalid_row_aborts_whole_import(self):
        path = self.write_csv(HEADER + ROWS + "Bad,PODCAST,soon,,,EN,\n")
        with self.assertRaisesMessage(CommandError, "line 5"):
            self.run_import(path)
        self.assertFalse(Quote.objects.exists())
