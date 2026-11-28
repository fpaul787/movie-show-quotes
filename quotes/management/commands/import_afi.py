import csv
from http.client import HTTPException
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from quotes.importing import import_rows, lock_quote_tables, parse_rows, summary
from quotes.sources import afi


class Command(BaseCommand):
    help = (
        "Fetch AFI's 100 Years...100 Movie Quotes from Wikipedia and import it. "
        "Safe to re-run: existing media and characters are reused and duplicate "
        "quotes are skipped. Use --dry-run first to review."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Print the parsed quotes and what would be created, then roll back.",
        )
        parser.add_argument(
            "--wikitext",
            type=Path,
            help="Parse this saved copy of the page's wikitext instead of fetching it.",
        )
        parser.add_argument(
            "--save-csv",
            type=Path,
            help="Also write the parsed rows to this CSV (import_quotes format), as a record.",
        )

    def handle(self, *args, dry_run, wikitext, save_csv, **options):
        if wikitext:
            try:
                page = wikitext.read_text(encoding="utf-8")
            except OSError as e:
                raise CommandError(f"Cannot read {wikitext}: {e}") from e
        else:
            try:
                page = afi.fetch_wikitext()
            # OSError covers URLError/HTTPError plus timeouts and dropped
            # connections while reading; HTTPException covers truncated
            # responses; KeyError/ValueError cover an unexpected API body.
            except (OSError, HTTPException, KeyError, ValueError) as e:
                raise CommandError(f"Could not fetch '{afi.PAGE}' from Wikipedia: {e}") from e

        try:
            table_rows = afi.parse_table(page)
        except ValueError as e:
            raise CommandError(f"Could not parse the quotes table: {e}") from e
        raw_rows, warnings = afi.to_import_rows(table_rows)
        for warning in warnings:
            self.stderr.write(self.style.WARNING(warning))

        rows, errors = parse_rows((f"rank {r['rank']}", r) for r in raw_rows)
        if errors:
            raise CommandError("Invalid rows, nothing imported:\n" + "\n".join(errors))

        if save_csv:
            self.write_csv(save_csv, rows)
        if dry_run:
            for raw, row in zip(raw_rows, rows):
                speaker = row["character"] or "-"
                text = row["text"].replace("\n", " / ")
                self.stdout.write(
                    f"{raw['rank']:>3}. {row['title']} ({row['release_year']}), {speaker}: {text}"
                )

        with transaction.atomic():
            lock_quote_tables()
            counts = import_rows(rows)
            if dry_run:
                transaction.set_rollback(True)

        self.stdout.write(self.style.SUCCESS(summary(counts, dry_run)))

    def write_csv(self, path, rows):
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("w", encoding="utf-8", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=afi.FIELDS)
            writer.writeheader()
            for row in rows:
                writer.writerow({**row, "tags": ";".join(row["tags"])})
        self.stdout.write(f"Wrote {len(rows)} rows to {path}")
