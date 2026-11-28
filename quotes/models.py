import hashlib
import hmac
import secrets

from django.conf import settings
from django.contrib.postgres.indexes import GinIndex
from django.core.exceptions import ValidationError
from django.core.validators import RegexValidator
from django.db import IntegrityError, models, transaction
from django.utils import timezone


class APIKey(models.Model):
    name = models.CharField(max_length=100, help_text="Who or what this key is for")
    # Null owner means a service key created in the admin. A user's keys are
    # deleted with the user so they can't outlive it as ownerless keys.
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.CASCADE
    )
    prefix = models.CharField(max_length=8, unique=True, editable=False)
    hashed_key = models.CharField(max_length=64, editable=False)
    is_active = models.BooleanField(default=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    last_used_at = models.DateTimeField(null=True, blank=True, editable=False)

    def __str__(self):
        return f"{self.name} ({self.prefix}...)"

    @staticmethod
    def _hash(raw_key):
        return hashlib.sha256(raw_key.encode()).hexdigest()

    def set_new_key(self):
        """Generate a key, store its hash, and return the raw key (shown once)."""
        self.prefix = secrets.token_hex(4)
        raw_key = f"{self.prefix}.{secrets.token_urlsafe(32)}"
        self.hashed_key = self._hash(raw_key)
        return raw_key

    def save_with_new_key(self, attempts=5):
        """Generate and save a key, retrying if the random prefix is already taken.

        The unique constraint is the only race-free check, so retry on it.
        """
        for attempt in range(attempts):
            raw_key = self.set_new_key()
            try:
                with transaction.atomic():
                    self.save()
            except IntegrityError:
                prefix_taken = (
                    APIKey.objects.filter(prefix=self.prefix).exists()
                )
                if not prefix_taken or attempt == attempts - 1:
                    raise
                continue
            return raw_key

    @classmethod
    def authenticate(cls, raw_key):
        """Return the matching usable APIKey, or None."""
        prefix, sep, _ = (raw_key or "").partition(".")
        if not sep:
            return None
        key = cls.objects.select_related("owner").filter(prefix=prefix).first()
        if key is None or not hmac.compare_digest(key.hashed_key, cls._hash(raw_key)):
            return None
        return key

    def is_revoked(self):
        # Keys of deactivated users are treated as revoked.
        return not self.is_active or (
            self.owner_id is not None and not self.owner.is_active
        )

    def is_usable(self):
        if self.is_revoked():
            return False
        return self.expires_at is None or self.expires_at > timezone.now()


class APIUsage(models.Model):
    """Requests counted per API key in a fixed UTC window."""

    class Window(models.TextChoices):
        MINUTE = "MINUTE", "Minute"
        DAY = "DAY", "Day"

    api_key = models.ForeignKey(
        APIKey, on_delete=models.CASCADE, related_name="usage"
    )
    window = models.CharField(max_length=6, choices=Window.choices)
    window_start = models.DateTimeField()
    count = models.PositiveIntegerField(default=0)

    class Meta:
        verbose_name_plural = "API usage"
        constraints = [
            models.UniqueConstraint(
                fields=["api_key", "window", "window_start"],
                name="unique_api_usage_window",
            ),
        ]
        indexes = [models.Index(fields=["window_start"])]

    def __str__(self):
        return f"{self.api_key_id} {self.window} {self.window_start:%Y-%m-%d %H:%M}: {self.count}"


LANGUAGE_CODE_VALIDATOR = RegexValidator(
    r"^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$",
    "Enter a lowercase ISO 639 language code, e.g. 'en' or 'pt-BR'.",
)


class Media(models.Model):
    class MediaType(models.TextChoices):
        MOVIE = "MOVIE", "Movie"
        TV_SHOW = "TV_SHOW", "TV Show"

    title = models.CharField(max_length=255)
    media_type = models.CharField(max_length=10, choices=MediaType.choices)
    release_year = models.PositiveSmallIntegerField()
    external_id = models.CharField(max_length=100, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name_plural = "media"
        indexes = [
            models.Index(fields=["title"]),
            GinIndex(
                fields=["title"], name="media_title_trgm_idx", opclasses=["gin_trgm_ops"]
            ),
            models.Index(fields=["media_type", "release_year"]),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["external_id"],
                condition=models.Q(external_id__isnull=False),
                name="unique_media_external_id",
            ),
            models.UniqueConstraint(
                fields=["title", "media_type", "release_year"],
                name="unique_media_title_type_year",
            ),
        ]

    @staticmethod
    def normalize_media_type(value):
        return str(value).strip().upper().replace("-", "_").replace(" ", "_")

    def clean(self):
        super().clean()
        if self.media_type:
            self.media_type = self.normalize_media_type(self.media_type)
        if self.external_id == "":
            self.external_id = None

    def save(self, *args, **kwargs):
        self.clean()
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.title} ({self.release_year})"


class Character(models.Model):
    name = models.CharField(max_length=255)
    media = models.ForeignKey(
        Media, on_delete=models.CASCADE, related_name="characters"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [
            models.Index(fields=["name"]),
            GinIndex(
                fields=["name"], name="character_name_trgm_idx", opclasses=["gin_trgm_ops"]
            ),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["media", "name"], name="unique_character_name_per_media"
            ),
        ]

    def __str__(self):
        return f"{self.name} ({self.media.title})"


class Quote(models.Model):
    text = models.TextField()
    media = models.ForeignKey(
        Media, on_delete=models.CASCADE, related_name="quotes"
    )
    character = models.ForeignKey(
        Character,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="quotes",
    )
    language = models.CharField(
        max_length=16, validators=[LANGUAGE_CODE_VALIDATOR]
    )
    tags = models.JSONField(default=list)
    # Preserved from the legacy Quote.created_at, which was a user-entered date.
    original_date = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [
            models.Index(fields=["language"]),
            models.Index(fields=["media", "character"]),
            GinIndex(fields=["tags"], name="quote_tags_gin_idx"),
            GinIndex(
                fields=["text"], name="quote_text_trgm_idx", opclasses=["gin_trgm_ops"]
            ),
        ]

    @staticmethod
    def normalize_tags(tags):
        """Lowercase and strip tags, dropping duplicates while keeping order."""
        return list(dict.fromkeys(t.strip().lower() for t in tags))

    def save(self, *args, **kwargs):
        if isinstance(self.tags, list) and all(isinstance(t, str) for t in self.tags):
            self.tags = self.normalize_tags(self.tags)
        super().save(*args, **kwargs)

    def clean(self):
        super().clean()
        if (
            self.character_id
            and self.media_id
            and self.character.media_id != self.media_id
        ):
            raise ValidationError(
                {"character": "Character must belong to the quote's media."}
            )
        if not isinstance(self.tags, list) or not all(
            isinstance(t, str) for t in self.tags
        ):
            raise ValidationError({"tags": "Tags must be a list of strings."})
        self.tags = self.normalize_tags(self.tags)

    def __str__(self):
        speaker = self.character.name if self.character_id else "Unknown"
        return f"{self.media.title} — {speaker}"
