"""Ayudantes para las migraciones."""
from django.db import migrations


def copy_public_ids_to_history(app_label, *model_names):
    """
    Al agregar `public_id` (core.models_base.PublicIdModel), cada fila del historial (simple-history)
    recibe un UUID al azar. Esto le copia el de su registro, para que el historial muestre el mismo
    identificador que la API; las filas de registros ya borrados conservan el suyo.
    """

    def forwards(apps, schema_editor):
        quote = schema_editor.quote_name
        for name in model_names:
            table = apps.get_model(app_label, name)._meta.db_table
            history = apps.get_model(app_label, f'Historical{name}')._meta.db_table
            schema_editor.execute(
                f"UPDATE {quote(history)} AS h SET public_id = t.public_id "
                f"FROM {quote(table)} AS t WHERE h.id = t.id"
            )
        # El UPDATE deja pendientes las revisiones diferidas de las FK del historial, y PostgreSQL no crea
        # los índices que Django agrega al final de la migración con eventos pendientes: se resuelven ya.
        schema_editor.execute("SET CONSTRAINTS ALL IMMEDIATE")

    return migrations.RunPython(forwards, migrations.RunPython.noop)


def encrypt_columns(app_label, tables):
    """
    Cifra las filas existentes de un modelo y de su historial cuando sus campos pasan a ser cifrados (RNF01,
    core/encryption.py); la reversa las deja en claro. `tables` es {modelo: columnas}. Va después de los
    AlterField que llevan las columnas a texto.
    """
    from core.encryption import decrypt_table, encrypt_table

    def run(transform):
        def operation(apps, schema_editor):
            for name, columns in tables.items():
                for model in (apps.get_model(app_label, name), apps.get_model(app_label, f'Historical{name}')):
                    transform(schema_editor.connection, model._meta.db_table, model._meta.pk.column, columns)
            # Igual que arriba: los índices y ALTER TABLE que siguen no admiten revisiones de FK pendientes.
            schema_editor.execute("SET CONSTRAINTS ALL IMMEDIATE")
        return operation

    return run(encrypt_table), run(decrypt_table)


INITIAL_LOAD = 'Carga inicial: el registro es anterior a su historial'


def backfill_initial_history(app_label, *model_names):
    """
    Lo que se creó en bloque (cuotas, abonos) no dejaba su primera versión en el historial. A cada fila sin
    ninguna se le agrega una de creación, con su fecha de creación y el motivo INITIAL_LOAD (RF11).
    """

    def forwards(apps, schema_editor):
        for name in model_names:
            model, history = apps.get_model(app_label, name), apps.get_model(app_label, f'Historical{name}')
            fields = [field.attname for field in model._meta.local_concrete_fields]
            missing = model._base_manager.exclude(pk__in=history._base_manager.values('id'))
            history._base_manager.bulk_create([
                history(**{field: getattr(row, field) for field in fields}, history_date=row.created_at,
                        history_type='+', history_change_reason=INITIAL_LOAD)
                for row in missing.iterator()], batch_size=1000)
        schema_editor.execute("SET CONSTRAINTS ALL IMMEDIATE")

    return migrations.RunPython(forwards, migrations.RunPython.noop)
