from django.db import models
from datetime import timedelta
import secrets


class Service(models.Model):
    """Model to store church services/meetings"""
    
    RECURRENCE_CHOICES = [
        ('none', 'One-time'),
        ('weekly', 'Weekly'),
        ('monthly', 'Monthly'),
    ]
    
    id = models.AutoField(primary_key=True)
    name = models.CharField(max_length=255)
    date = models.DateField(null=True, blank=True)  # Nullable for recurring services
    start_time = models.TimeField()
    end_time = models.TimeField(null=True, blank=True)
    description = models.TextField(blank=True, null=True)
    location = models.CharField(max_length=255, blank=True, null=True)
    
    # Recurring service fields
    is_recurring = models.BooleanField(default=False)
    recurrence_pattern = models.CharField(
        max_length=20, 
        choices=RECURRENCE_CHOICES, 
        default='none'
    )
    parent_service = models.ForeignKey(
        'self', 
        on_delete=models.CASCADE, 
        null=True, 
        blank=True,
        related_name='instances'
    )
    
    # Lazy-loading tracking: DATE until which instances have been generated
    # Enables on-demand session generation without batch-creating all upfront
    generated_until = models.DateField(null=True, blank=True, help_text="Last date instances were generated until")
    
    # Self check-in token (generated lazily on first request)
    checkin_token = models.CharField(
        max_length=64,
        unique=True,
        null=True,
        blank=True,
        db_index=True,
        help_text="Unguessable token for public self check-in QR. Generated lazily."
    )
    
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    def get_or_create_checkin_token(self):
        """Lazily generate and return a unique check-in token."""
        if not self.checkin_token:
            self.checkin_token = secrets.token_urlsafe(32)
            self.save(update_fields=['checkin_token', 'updated_at'])
        return self.checkin_token
    
    def rotate_checkin_token(self):
        """Replace the current token with a fresh one, invalidating the old QR."""
        self.checkin_token = secrets.token_urlsafe(32)
        self.save(update_fields=['checkin_token', 'updated_at'])
        return self.checkin_token
    
    class Meta:
        ordering = ['-date', '-start_time']
    
    def __str__(self):
        return f"{self.name} - {self.date} at {self.start_time}"


class CheckinVerificationQR(models.Model):
    """Global second-step QR credential shared by all service check-ins."""

    ROTATION_CHOICES = [
        ('week', '1 week'),
        ('month', '1 month'),
        ('year', '1 year'),
    ]
    ROTATION_DAYS = {
        'week': 7,
        'month': 30,
        'year': 365,
    }

    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    token = models.CharField(max_length=64, unique=True)
    rotation_period = models.CharField(
        max_length=10,
        choices=ROTATION_CHOICES,
        default='week',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()

    @classmethod
    def get_active(cls):
        """Return the single active QR credential, rotating it after expiry."""
        from django.utils import timezone

        instance, _ = cls.objects.get_or_create(
            id=1,
            defaults={
                'token': secrets.token_urlsafe(32),
                'expires_at': timezone.now() + timedelta(days=7),
            },
        )
        if instance.expires_at <= timezone.now():
            instance.rotate()
        return instance

    def rotate(self, rotation_period=None):
        from django.utils import timezone

        if rotation_period is not None:
            if rotation_period not in self.ROTATION_DAYS:
                raise ValueError('Unsupported QR rotation period.')
            self.rotation_period = rotation_period
        self.token = secrets.token_urlsafe(32)
        self.created_at = timezone.now()
        self.expires_at = self.created_at + timedelta(
            days=self.ROTATION_DAYS[self.rotation_period]
        )
        self.save(update_fields=['token', 'rotation_period', 'created_at', 'expires_at'])
        return self


class CheckinLocation(models.Model):
    """Single church geofence used by public self check-in."""

    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    latitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    longitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    radius_meters = models.PositiveIntegerField(default=50)
    updated_at = models.DateTimeField(auto_now=True)

    @property
    def is_configured(self):
        return self.latitude is not None and self.longitude is not None
