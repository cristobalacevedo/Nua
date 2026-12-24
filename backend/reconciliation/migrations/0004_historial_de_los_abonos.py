"""Versión inicial en el historial de los abonos importados antes de que la dejaran (RF11)."""
from django.db import migrations

from core.migration_utils import backfill_initial_history


class Migration(migrations.Migration):
    dependencies = [('reconciliation', '0003_datos_cifrados')]

    operations = [backfill_initial_history('reconciliation', 'BankMovement')]
