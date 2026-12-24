"""
Archivos subidos (`/media/…`, DEF-19): solo con sesión y solo los que la persona puede ver.

Cada archivo se busca por su nombre en los registros de la cartera, con el mismo criterio que la API
(`scope_for_user`): los de otra corredora, los de una propiedad a cargo de otro corredor (con "solo las propias"),
los eliminados y los que no son de nadie dan 404. Las cartolas de la conciliación no se sirven.

En producción lo entrega nginx: Django responde `X-Accel-Redirect` hacia una ubicación interna
(MEDIA_ACCEL_PREFIX) y no lee el archivo. En desarrollo lo entrega Django.
"""
import mimetypes
from urllib.parse import quote

from django.apps import apps
from django.conf import settings
from django.http import FileResponse, Http404, HttpResponse
from drf_spectacular.utils import extend_schema
from rest_framework.renderers import BaseRenderer, JSONRenderer
from rest_framework.views import APIView

from .scoping import scope_for_user

# Qué archivos se sirven: (app, modelo, campo).
SERVED = (('properties', 'PropertyImage', 'image'), ('properties', 'Expense', 'invoice_image'))


class AnyRenderer(BaseRenderer):
    """El navegador pide `image/*`: sin esto, la negociación de DRF respondería 406."""
    media_type = '*/*'
    format = ''

    def render(self, data, accepted_media_type=None, renderer_context=None):
        return JSONRenderer().render(data)


def find_file(user, path):
    """El archivo `path` si el usuario lo puede ver; None si no."""
    if user.organization.logo and user.organization.logo.name == path:
        return user.organization.logo
    for app_label, model_name, field in SERVED:
        record = scope_for_user(apps.get_model(app_label, model_name).objects.filter(**{field: path}), user).first()
        if record is not None:
            return getattr(record, field)
    return None


class MediaView(APIView):
    renderer_classes = [JSONRenderer, AnyRenderer]

    @extend_schema(exclude=True)
    def get(self, request, path):
        stored = find_file(request.user, path)
        if stored is None or not stored.storage.exists(stored.name):
            raise Http404
        content_type = mimetypes.guess_type(path)[0] or 'application/octet-stream'
        if settings.MEDIA_ACCEL_PREFIX:
            response = HttpResponse(content_type=content_type)
            response['X-Accel-Redirect'] = settings.MEDIA_ACCEL_PREFIX + quote(path)
        else:
            response = FileResponse(stored.storage.open(stored.name), content_type=content_type)
        # Solo en el navegador de quien lo pidió, nunca en un caché compartido.
        response['Cache-Control'] = 'private, max-age=300'
        response['X-Content-Type-Options'] = 'nosniff'
        return response
