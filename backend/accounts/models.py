from django.db import models
from django.contrib.auth.models import AbstractUser
from simple_history.models import HistoricalRecords

class RoleChoices(models.TextChoices):
    MASTER = 'MASTER', 'Master'
    ADMIN = 'ADMIN', 'Admin'
    SUPERUSER = 'SUPERUSER', 'Superuser'
    USER = 'USER', 'User'
    GUEST = 'GUEST', 'Guest'

class User(AbstractUser):
    # AbstractUser already provides fields like username, email, password, first_name, last_name
    role = models.CharField(max_length=20, choices=RoleChoices.choices, default=RoleChoices.USER)
    updated_at = models.DateTimeField(auto_now=True)
    history = HistoricalRecords()

    def __str__(self):
        return self.username
