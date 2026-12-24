"""
Historial y registros que la app no puede alterar (RF11), también en la base de datos.

El rol con que corre la app (`nua_app`, organizations/rls.py) solo agrega y lee versiones en las tablas
históricas de simple_history: no las modifica ni las borra. Tampoco puede borrar filas de la cartera ni
cuentas: eliminar es marcar (core/soft_delete.py). El dueño de las tablas sí puede, y solo lo hace para la
retención (`purge_organization`) y las migraciones.

Una tabla histórica nueva recibe todos los permisos por defecto: su migración llama a `revoke` (la guardia es
organizations/tests_history_guard.py).
"""
from django.apps import apps as global_apps

from core.soft_delete import SoftDeleteModel

from .rls import APP_ROLE

APPEND_ONLY = 'UPDATE, DELETE, TRUNCATE'
NO_DELETE = 'DELETE, TRUNCATE'


def history_models(apps=global_apps):
    return [model for model in apps.get_models() if model.__name__.startswith('Historical')]


def soft_delete_models():
    """Lo que se elimina marcándolo: los modelos de SoftDeleteModel y las cuentas (User.remove)."""
    return [model for model in global_apps.get_models() if issubclass(model, SoftDeleteModel)] \
        + [global_apps.get_model('accounts', 'User')]


def revoke(schema_editor, tables, privileges):
    if schema_editor.connection.vendor != 'postgresql':
        return
    for table in tables:
        schema_editor.execute(f'REVOKE {privileges} ON {schema_editor.quote_name(table)} FROM {APP_ROLE}')


def grant(schema_editor, tables, privileges):
    if schema_editor.connection.vendor != 'postgresql':
        return
    for table in tables:
        schema_editor.execute(f'GRANT {privileges} ON {schema_editor.quote_name(table)} TO {APP_ROLE}')
