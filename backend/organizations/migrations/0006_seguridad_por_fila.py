"""
RLS de PostgreSQL en la cartera (plan, sección 4.4, capa 3; fase 7).

- Crea el rol `nua_app` (sin ingreso todavía: `manage.py db_app_role` le pone clave en producción), sin
  BYPASSRLS y sin ser dueño de las tablas. Le da lectura y escritura en todas las tablas, también en las
  que creen migraciones futuras, salvo modificar o borrar la auditoría.
- Activa y fuerza la RLS en las tablas de la cartera y sus históricas, con la política por
  `app.organization_id`. Los tipos de propiedad globales (sin corredora) se leen, pero no se escriben.

En otro motor que no sea PostgreSQL no hace nada.
"""
from django.db import migrations

from organizations.rls import APP_ROLE, SETTING, SHARED_CATALOG_MODELS

# La cartera al crear esta migración. Las tablas que llegaron después activan su RLS en su propia migración
# (organizations.rls.enable_portfolio_rls): esta lista no cambia, así una base nueva migra igual.
PORTFOLIO_MODELS = (
    ('people', 'Person'),
    ('properties', 'Property'),
    ('properties', 'Rental'),
    ('properties', 'Payment'),
    ('properties', 'Expense'),
    ('properties', 'PropertyImage'),
    ('properties', 'RiskAssessment'),
)

CURRENT = f"NULLIF(current_setting('{SETTING}', true), '')::bigint"


def tables(apps, models):
    for app_label, name in models:
        yield apps.get_model(app_label, name)._meta.db_table
        yield apps.get_model(app_label, f'Historical{name}')._meta.db_table


def forwards(apps, schema_editor):
    if schema_editor.connection.vendor != 'postgresql':
        return
    run = schema_editor.execute
    audit = apps.get_model('backoffice', 'AuditEntry')._meta.db_table
    run(f"""
        DO $$ BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '{APP_ROLE}') THEN
                CREATE ROLE {APP_ROLE} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
            END IF;
        END $$;
    """)
    run(f"GRANT USAGE ON SCHEMA public TO {APP_ROLE}")
    run(f"GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO {APP_ROLE}")
    run(f"GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO {APP_ROLE}")
    run(f"ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO {APP_ROLE}")
    run(f"ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO {APP_ROLE}")
    # La auditoría solo agrega entradas, también en la base de datos (plan, sección 4.9).
    run(f"REVOKE UPDATE, DELETE, TRUNCATE ON {audit} FROM {APP_ROLE}")

    for table in tables(apps, PORTFOLIO_MODELS):
        run(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        run(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        run(f"CREATE POLICY organization_isolation ON {table} "
            f"USING (organization_id = {CURRENT}) WITH CHECK (organization_id = {CURRENT})")
    for table in tables(apps, SHARED_CATALOG_MODELS):
        run(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        run(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        run(f"CREATE POLICY organization_read ON {table} FOR SELECT "
            f"USING (organization_id IS NULL OR organization_id = {CURRENT})")
        run(f"CREATE POLICY organization_write ON {table} "
            f"USING (organization_id = {CURRENT}) WITH CHECK (organization_id = {CURRENT})")


def backwards(apps, schema_editor):
    if schema_editor.connection.vendor != 'postgresql':
        return
    run = schema_editor.execute
    for table in tables(apps, PORTFOLIO_MODELS):
        run(f"DROP POLICY IF EXISTS organization_isolation ON {table}")
        run(f"ALTER TABLE {table} NO FORCE ROW LEVEL SECURITY")
        run(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")
    for table in tables(apps, SHARED_CATALOG_MODELS):
        run(f"DROP POLICY IF EXISTS organization_read ON {table}")
        run(f"DROP POLICY IF EXISTS organization_write ON {table}")
        run(f"ALTER TABLE {table} NO FORCE ROW LEVEL SECURITY")
        run(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")
    # El rol queda (es de todo el servidor y puede tener otras bases); solo se le quitan los permisos aquí.
    run(f"ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM {APP_ROLE}")
    run(f"ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM {APP_ROLE}")
    run(f"REVOKE ALL ON ALL TABLES IN SCHEMA public FROM {APP_ROLE}")
    run(f"REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM {APP_ROLE}")
    run(f"REVOKE USAGE ON SCHEMA public FROM {APP_ROLE}")


class Migration(migrations.Migration):
    dependencies = [
        ('organizations', '0005_planes_iniciales'),
        ('accounts', '0005_correo_unico_y_titular'),
        ('people', '0005_organizacion_obligatoria'),
        ('properties', '0009_tamano_de_archivos'),
        ('backoffice', '0001_initial'),
    ]

    operations = [migrations.RunPython(forwards, backwards)]
