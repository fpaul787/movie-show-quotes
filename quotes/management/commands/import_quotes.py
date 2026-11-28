import csv
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from quotes.importing import import_rows, lock_quote_tables, parse_rows, summary

REQUIRED_COLUMNS = {"title", "media_type", "release_year", "text", "language"}


class Command(BaseCommand):
    help = (
        "Import quotes from a CSV with columns title, media_type, release_year, "
        "character, text, language, tags (tags separated by ';'). Safe to re-run: "
        "existing media and characters are reused and duplicate quotes are skipped."
    )

    def add_arguments(self, parser):
        parser.add_argument("csv_path", type=Path)
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Report what would be created, then roll back.",
        )

    def handle(self, *args, csv_path, dry_run, **options):
        try:
            with csv_path.open(encoding="utf-8-sig", newline="") as f:
                reader = csv.DictReader(f)
                missing = REQUIRED_COLUMNS - set(reader.fieldnames or [])
                if missing:
                    raise CommandError(f"Missing columns: {', '.join(sorted(missing))}")
                # Line 1 is the header.
                raw_rows = [(f"line {n}", raw) for n, raw in enumerate(reader, start=2)]
        except OSError as e:
            raise CommandError(f"Cannot read {csv_path}: {e}") from e

        rows, errors = parse_rows(raw_rows)
        if errors:
            raise CommandError("Invalid rows, nothing imported:\n" + "\n".join(errors))

        with transaction.atomic():
            lock_quote_tables()
            counts = import_rows(rows)
            if dry_run:
                transaction.set_rollback(True)

        self.stdout.write(self.style.SUCCESS(summary(counts, dry_run)))
