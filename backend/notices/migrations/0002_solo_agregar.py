"""RLS por corredora en el registro de avisos, que la app solo lee y agrega (organizations/history_guard.py)."""
from django.db import migrations

from organizations.history_guard import APPEND_ONLY, grant, revoke
from organizations.rls import disable_portfolio_rls, enable_portfolio_rls


def forwards(apps, schema_editor):
    tables = [apps.get_model('notices', 'Notice')._meta.db_table]
    enable_portfolio_rls(schema_editor, tables)
    revoke(schema_editor, tables, APPEND_ONLY)


def backwards(apps, schema_editor):
    tables = [apps.get_model('notices', 'Notice')._meta.db_table]
    grant(schema_editor, tables, 'UPDATE, DELETE')
    disable_portfolio_rls(schema_editor, tables)


class Migration(migrations.Migration):
    dependencies = [('notices', '0001_avisos_de_pago'), ('organizations', '0010_historial_inmutable')]

    operations = [migrations.RunPython(forwards, backwards)]
