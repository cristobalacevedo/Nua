"""RLS de PostgreSQL en las tablas de la conciliación y sus históricas (organizations/rls.py)."""
from django.db import migrations

from organizations.rls import disable_portfolio_rls, enable_portfolio_rls

MODELS = ('BankStatement', 'BankMovement', 'ReconciledPayment')


def tables(apps):
    for name in MODELS:
        yield apps.get_model('reconciliation', name)._meta.db_table
        yield apps.get_model('reconciliation', f'Historical{name}')._meta.db_table


def forwards(apps, schema_editor):
    enable_portfolio_rls(schema_editor, list(tables(apps)))


def backwards(apps, schema_editor):
    disable_portfolio_rls(schema_editor, list(tables(apps)))


class Migration(migrations.Migration):
    dependencies = [
        ('reconciliation', '0001_initial'),
        # El rol nua_app y sus permisos por defecto sobre las tablas nuevas.
        ('organizations', '0006_seguridad_por_fila'),
    ]

    operations = [migrations.RunPython(forwards, backwards)]
