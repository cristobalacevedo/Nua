"""
Seguridad por fila de PostgreSQL (anexos/plan-consola-plataforma.md, sección 4.4, capa 3; fase 7).

La app corre con el rol `nua_app`, que no es dueño de las tablas ni tiene BYPASSRLS. Las tablas de la
cartera tienen RLS forzada con una política que compara `organization_id` con la variable de la
transacción `app.organization_id`: sin variable no se ve ninguna fila (falla cerrada).

- En la API, la autenticación de la app fija la variable con la corredora del usuario en la transacción
  de la petición (ATOMIC_REQUESTS); la de la consola la deja vacía (la consola no lee la cartera).
- Lo que recorre varias corredoras (uso, retención) usa `organization_context(org)`, una a la vez.
- Las migraciones y los `manage.py` corren con el dueño de las tablas (DB_USER).
"""
from contextlib import contextmanager

from django.db import connection, transaction

SETTING = 'app.organization_id'
APP_ROLE = 'nua_app'

# Tablas de la cartera con RLS: (app, modelo). Sus tablas históricas (simple_history) también.
PORTFOLIO_MODELS = (
    ('people', 'Person'),
    ('properties', 'Property'),
    ('properties', 'Rental'),
    ('properties', 'Payment'),
    ('properties', 'Expense'),
    ('properties', 'PropertyImage'),
    ('properties', 'RiskAssessment'),
    # Conciliación por cartola (RF07): RLS en reconciliation/migrations/0002.
    ('reconciliation', 'BankStatement'),
    ('reconciliation', 'BankMovement'),
    ('reconciliation', 'ReconciledPayment'),
    # Comprobantes y liquidaciones (RF08): RLS en documents/migrations/0002.
    ('documents', 'IssuedDocument'),
    ('documents', 'DocumentItem'),
    ('documents', 'DocumentVoid'),
    # Avisos de pago enviados (RF12): RLS en notices/migrations/0002.
    ('notices', 'Notice'),
)
# Los tipos de propiedad sin corredora son globales: todos los leen y solo el dueño los escribe.
SHARED_CATALOG_MODELS = (('properties', 'PropertyType'),)

# Modelos con `organization` que quedan fuera de la RLS a propósito: la cuenta, la suscripción, el uso
# y la auditoría los lee la consola (o el ingreso, antes de saber la corredora); no son la cartera.
OUTSIDE_RLS = {'accounts.User', 'accounts.HistoricalUser', 'backoffice.AuditEntry', 'organizations.Subscription',
               'organizations.HistoricalSubscription', 'organizations.OrganizationUsage'}


def _is_postgres():
    return connection.vendor == 'postgresql'


def set_current_organization(organization_id):
    """Fija la corredora de la transacción en curso (vacía: ninguna). Sin transacción no dura nada."""
    if not _is_postgres():
        return
    with connection.cursor() as cursor:
        cursor.execute("SELECT set_config(%s, %s, true)", [SETTING, '' if organization_id is None else str(organization_id)])


def current_organization():
    if not _is_postgres():
        return None
    with connection.cursor() as cursor:
        cursor.execute("SELECT NULLIF(current_setting(%s, true), '')", [SETTING])
        value = cursor.fetchone()[0]
    return int(value) if value else None


@contextmanager
def organization_context(organization):
    """
    Trabaja con los datos de una corredora (comandos y servicios que recorren varias). Abre una
    transacción (o un savepoint) y al salir deja la variable como estaba.
    """
    organization_id = getattr(organization, 'pk', organization)
    with transaction.atomic():
        previous = current_organization()
        set_current_organization(organization_id)
        try:
            yield
        finally:
            set_current_organization(previous)


@contextmanager
def app_role():
    """Para los tests: la conexión actúa como `nua_app` (sujeta a la RLS) dentro del bloque."""
    with connection.cursor() as cursor:
        cursor.execute(f'SET ROLE {APP_ROLE}')
    try:
        yield
    finally:
        with connection.cursor() as cursor:
            cursor.execute('RESET ROLE')


# ── Políticas (para las migraciones) ──

CURRENT_ORGANIZATION_SQL = f"NULLIF(current_setting('{SETTING}', true), '')::bigint"


def enable_portfolio_rls(schema_editor, tables):
    """Fuerza la RLS con la política de la corredora en `tables` (las de un modelo nuevo y su histórica)."""
    if schema_editor.connection.vendor != 'postgresql':
        return
    for table in tables:
        schema_editor.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        schema_editor.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        schema_editor.execute(f"CREATE POLICY organization_isolation ON {table} "
                              f"USING (organization_id = {CURRENT_ORGANIZATION_SQL}) "
                              f"WITH CHECK (organization_id = {CURRENT_ORGANIZATION_SQL})")


def disable_portfolio_rls(schema_editor, tables):
    if schema_editor.connection.vendor != 'postgresql':
        return
    for table in tables:
        schema_editor.execute(f"DROP POLICY IF EXISTS organization_isolation ON {table}")
        schema_editor.execute(f"ALTER TABLE {table} NO FORCE ROW LEVEL SECURITY")
        schema_editor.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")
