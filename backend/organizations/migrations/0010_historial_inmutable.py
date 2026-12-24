"""
El historial solo crece y la cartera no se borra, también en la base de datos (RF11, organizations/history_guard.py):
el rol con que corre la app pierde UPDATE y DELETE sobre las tablas históricas, y DELETE sobre la cartera y las
cuentas.
"""
from django.db import migrations

from organizations.history_guard import APPEND_ONLY, NO_DELETE, grant, history_models, revoke

# Las que se eliminan marcándolas al crear esta migración (una lista fija, como en 0006).
SOFT_DELETE_MODELS = (
    ('people', 'Person'), ('properties', 'PropertyType'), ('properties', 'Property'), ('properties', 'Rental'),
    ('properties', 'Payment'), ('properties', 'Expense'), ('accounts', 'User'),
)


def tables(apps):
    return ([model._meta.db_table for model in history_models(apps)],
            [apps.get_model(app, name)._meta.db_table for app, name in SOFT_DELETE_MODELS])


def forwards(apps, schema_editor):
    history, portfolio = tables(apps)
    revoke(schema_editor, history, APPEND_ONLY)
    revoke(schema_editor, portfolio, NO_DELETE)


def backwards(apps, schema_editor):
    history, portfolio = tables(apps)
    grant(schema_editor, history, 'UPDATE, DELETE')
    grant(schema_editor, portfolio, 'DELETE')


class Migration(migrations.Migration):
    dependencies = [
        ('organizations', '0009_datos_cifrados'),
        ('accounts', '0007_eliminacion_logica'),
        ('core', '0004_valor_uf'),
        ('people', '0008_eliminacion_logica'),
        ('properties', '0013_eliminacion_logica'),
        ('reconciliation', '0004_historial_de_los_abonos'),
    ]

    operations = [migrations.RunPython(forwards, backwards)]
