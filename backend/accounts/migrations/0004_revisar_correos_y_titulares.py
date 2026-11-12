"""
Antes de exigir el correo (único, sin importar mayúsculas) y un titular por corredora (0005):

- Si hay cuentas sin correo o con correos repetidos, la migración se detiene y las lista: hay que
  corregirlas en el admin de Django (o con manage.py shell) y volver a migrar. No se inventan correos.
- Si una corredora tiene más de un MASTER, queda como titular el más antiguo y los demás pasan a ADMIN.
"""
from collections import defaultdict

from django.db import migrations


def revisar(apps, schema_editor):
    User = apps.get_model('accounts', 'User')
    sin_correo = list(User.objects.filter(email__regex=r'^\s*$').values_list('username', flat=True))
    por_correo = defaultdict(list)
    for username, email in User.objects.exclude(email__regex=r'^\s*$').values_list('username', 'email'):
        por_correo[email.strip().lower()].append(username)
    repetidos = {email: users for email, users in por_correo.items() if len(users) > 1}
    if sin_correo or repetidos:
        detalle = []
        if sin_correo:
            detalle.append(f"sin correo: {', '.join(sin_correo)}")
        for email, users in repetidos.items():
            detalle.append(f"{email} repetido en: {', '.join(users)}")
        raise RuntimeError(
            "Desde ahora se ingresa con el correo, que debe ser único. Corrige estas cuentas y vuelve a "
            "migrar: " + '; '.join(detalle)
        )

    titulares = User.objects.filter(role='MASTER', organization__isnull=False).order_by('date_joined', 'id')
    vistos = set()
    for user in titulares:
        if user.organization_id in vistos:
            User.objects.filter(pk=user.pk).update(role='ADMIN')
        else:
            vistos.add(user.organization_id)


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0003_organizacion_rol_plataforma_rut'),
    ]

    operations = [
        migrations.RunPython(revisar, migrations.RunPython.noop),
    ]
