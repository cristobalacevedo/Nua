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
