"""
Los documentos emitidos no cambian, tampoco en la base de datos (RF08): RLS por corredora, y el rol con que corre
la app solo lee y agrega filas (organizations/rls.py, organizations/history_guard.py).
"""
from django.db import migrations

from organizations.history_guard import APPEND_ONLY, grant, revoke
from organizations.rls import disable_portfolio_rls, enable_portfolio_rls


def tables(apps):
    return [apps.get_model('documents', name)._meta.db_table
            for name in ('IssuedDocument', 'DocumentItem', 'DocumentVoid')]


def forwards(apps, schema_editor):
    enable_portfolio_rls(schema_editor, tables(apps))
    revoke(schema_editor, tables(apps), APPEND_ONLY)


def backwards(apps, schema_editor):
    grant(schema_editor, tables(apps), 'UPDATE, DELETE')
    disable_portfolio_rls(schema_editor, tables(apps))


class Migration(migrations.Migration):
    dependencies = [('documents', '0001_initial'), ('organizations', '0010_historial_inmutable')]

    operations = [migrations.RunPython(forwards, backwards)]
