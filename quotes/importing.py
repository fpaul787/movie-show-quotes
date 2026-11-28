"""Shared quote import logic used by the import_quotes and import_afi commands.

Rows are dicts with the keys title, media_type, release_year, character,
text, language and tags (a list of strings, or a ';'-separated string).
Importing only adds: existing media and characters are reused and quotes whose
media and text already exist are skipped, so re-running is safe.
"""

from django.core.exceptions import ValidationError
from django.db import connection

from .models import LANGUAGE_CODE_VALIDATOR, Character, Media, Quote

TAG_SEPARATOR = ";"


def normalize_text(value):
    """Trim each line and collapse runs of spaces so re-imports match."""
    lines = (" ".join(line.split()) for line in value.strip().splitlines())
    return "\n".join(line for line in lines if line)


def parse_row(raw):
    """Validate and normalize one row. Raises ValidationError listing every problem."""

    def get(column):
        return str(raw.get(column) or "").strip()

    problems = []
    title = get("title")
    if not title:
        problems.append("title is required")
    media_type = Media.normalize_media_type(get("media_type"))
    if media_type not in Media.MediaType.values:
        problems.append(f"unknown media_type {get('media_type')!r}")
    try:
        release_year = int(get("release_year"))
    except ValueError:
        problems.append(f"release_year {get('release_year')!r} is not a number")
        release_year = None
    text = normalize_text(get("text"))
    if not text:
        problems.append("text is required")
    language = get("language")
    try:
        LANGUAGE_CODE_VALIDATOR(language)
    except ValidationError:
        problems.append(f"invalid language {language!r}")
    if problems:
        raise ValidationError(problems)

    tags = raw.get("tags") or []
    if isinstance(tags, str):
        tags = tags.split(TAG_SEPARATOR)
    return {
        "title": title,
        "media_type": media_type,
        "release_year": release_year,
        "character": get("character"),
        "text": text,
        "language": language,
        "tags": Quote.normalize_tags([t for t in tags if t.strip()]),
    }


def parse_rows(raw_rows):
    """Parse (label, raw) pairs. Returns (rows, errors), errors as 'label: message'."""
    rows, errors = [], []
    for label, raw in raw_rows:
        try:
            rows.append(parse_row(raw))
        except ValidationError as e:
            errors.append(f"{label}: {'; '.join(e.messages)}")
    return rows, errors


def lock_quote_tables():
    """Serialize imports. Quote has no unique constraint, so this keeps the
    duplicate check race-free (same lock as seed_quotes). Call inside a transaction."""
    if connection.vendor != "postgresql":
        return
    tables = ", ".join(
        connection.ops.quote_name(m._meta.db_table) for m in (Media, Character, Quote)
    )
    with connection.cursor() as cursor:
        cursor.execute(f"LOCK TABLE {tables} IN SHARE ROW EXCLUSIVE MODE")


def import_rows(rows):
    """Import parsed rows. Call inside a transaction after lock_quote_tables()."""
    counts = {"media": 0, "characters": 0, "quotes": 0, "skipped": 0}
    for row in rows:
        media, created = Media.objects.get_or_create(
            title=row["title"],
            media_type=row["media_type"],
            release_year=row["release_year"],
        )
        counts["media"] += created

        character = None
        if row["character"]:
            character, created = Character.objects.get_or_create(
                media=media, name=row["character"]
            )
            counts["characters"] += created

        if Quote.objects.filter(media=media, text=row["text"]).exists():
            counts["skipped"] += 1
            continue

        Quote.objects.create(
            media=media,
            character=character,
            text=row["text"],
            language=row["language"],
            tags=row["tags"],
        )
        counts["quotes"] += 1
    return counts


def summary(counts, dry_run):
    prefix = "[dry run] Would create" if dry_run else "Created"
    return (
        f"{prefix} {counts['media']} media, {counts['characters']} characters, "
        f"{counts['quotes']} quotes; skipped {counts['skipped']} duplicate quotes."
    )
