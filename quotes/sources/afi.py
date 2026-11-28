"""Parse AFI's 100 Years...100 Movie Quotes from Wikipedia into import rows.

Used by `python manage.py import_afi`. Rows use the same shape as
quotes.importing (and the import_quotes CSV columns).
"""

import json
import re
import urllib.parse
import urllib.request

PAGE = "AFI's 100 Years...100 Movie Quotes"
API_URL = "https://en.wikipedia.org/w/api.php"
USER_AGENT = "movie-show-quotes-data-import/1.0 (quote dataset import)"
TAG = "afi-100"

FIELDS = ["title", "media_type", "release_year", "character", "text", "language", "tags"]


def fetch_wikitext():
    query = urllib.parse.urlencode(
        {"action": "parse", "page": PAGE, "prop": "wikitext", "format": "json", "formatversion": 2}
    )
    request = urllib.request.Request(f"{API_URL}?{query}", headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.load(response)["parse"]["wikitext"]


def _replace_templates(text):
    """Expand or drop {{...}} templates, innermost first."""
    pattern = re.compile(r"\{\{([^{}]*)\}\}")
    while True:
        new = pattern.sub(lambda m: _expand_template(m.group(1)), text)
        if new == text:
            return new
        text = new


def _expand_template(body):
    name, *args = [part.strip() for part in body.split("|")]
    name = name.lower()
    if name == "sortname":  # {{sortname|The|Godfather|link|sortkey}} -> "The Godfather"
        return " ".join(a for a in args[:2] if a)
    if name == "nbsp":
        return " "
    if name == "not a typo":
        return "".join(args)
    return ""  # efn, cite*, cbignore and anything else: footnotes, not content


def _replace_links(text):
    # [[target|label]] -> label, [[target]] -> target
    return re.sub(r"\[\[(?:[^\[\]|]*\|)?([^\[\]]*)\]\]", r"\1", text)


def strip_footnotes(text):
    """Drop comments and <ref>s, which can span lines and break row parsing."""
    text = re.sub(r"<!--.*?-->", "", text, flags=re.S)
    text = re.sub(r"<ref[^>/]*/>", "", text)
    return re.sub(r"<ref[^>]*>.*?</ref>", "", text, flags=re.S)


def clean(cell):
    text = strip_footnotes(cell)
    text = _replace_templates(text)
    text = _replace_links(text)
    text = re.sub(r"<br\s*/?>", "\n", text)
    text = text.replace("'''", "").replace("''", "").replace("&nbsp;", " ")
    text = re.sub(r"[ \t]+", " ", text)
    return "\n".join(line.strip() for line in text.split("\n")).strip()


def strip_outer_quotes(text):
    if len(text) >= 2 and text[0] == '"' and text[-1] == '"':
        return text[1:-1].strip()
    return text


def first_table(wikitext):
    start = wikitext.index('{| class="wikitable')
    end = wikitext.index("\n|}", start)
    return wikitext[start:end]


def parse_table(wikitext):
    """Return the table's rows as dicts with rank, text, character, title, release_year."""
    table = strip_footnotes(first_table(wikitext))
    rows = []
    for chunk in table.split("\n|-")[1:]:  # first chunk is the header
        cells = [line[1:] for line in chunk.strip().split("\n") if line.startswith("|")]
        if len(cells) != 6:
            raise ValueError(f"Expected 6 cells, got {len(cells)}: {chunk[:120]!r}")
        rank, quote, character, _actor, film, year = cells
        rows.append(
            {
                "rank": int(clean(rank)),
                "text": strip_outer_quotes(clean(quote)),
                "character": clean(character),
                "title": clean(film),
                "release_year": int(clean(year)),
            }
        )
    return rows


def to_import_rows(table_rows):
    """Convert table rows to import rows, ordered by rank.

    Returns (rows, warnings). A character cell naming several speakers becomes
    an empty character, since a quote links to at most one character.
    """
    rows, warnings = [], []
    for row in sorted(table_rows, key=lambda r: r["rank"]):
        character = row["character"]
        speakers = [s.strip(" ,") for s in re.split(r"\n| and ", character) if s.strip(" ,")]
        if len(speakers) > 1:
            warnings.append(
                f"rank {row['rank']}: several speakers ({', '.join(speakers)}); "
                "character left empty"
            )
            character = ""
        rows.append(
            {
                "rank": row["rank"],
                "title": row["title"],
                "media_type": "MOVIE",
                "release_year": row["release_year"],
                "character": character,
                "text": row["text"],
                "language": "en",
                "tags": [TAG],
            }
        )
    return rows, warnings
