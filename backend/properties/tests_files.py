"""
Archivos subidos (anexos/plan-pruebas-automatizadas.md, sección 5.1, punto 7): fotos de propiedades y boletas
de gastos. Un archivo que no es imagen, una "bomba" de descompresión y un nombre con ../ se rechazan o se
limpian con un 400, nunca con un 500 ni escribiendo fuera de la carpeta de medios.
"""
import io
import shutil
import struct
import tempfile
import zlib
from datetime import date
from pathlib import Path
from unittest import mock

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings, tag
from django.urls import reverse
from PIL import Image
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken

from organizations.testing import make_member, make_organization
from organizations.tests_isolation import build_portfolio
from properties.models import Expense, PropertyImage

MEDIA = tempfile.mkdtemp(prefix='nua-media-')


def png(width=8, height=8):
    buffer = io.BytesIO()
    Image.new('RGB', (width, height), 'white').save(buffer, format='PNG')
    return buffer.getvalue()


def png_declaring(width, height):
    """Un PNG mínimo que declara dimensiones enormes (sin los píxeles): la "bomba" no ocupa nada en disco."""
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)
    header = struct.pack('>IIBBBBB', width, height, 1, 0, 0, 0, 0)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', header) + chunk(b'IDAT', zlib.compress(b'\x00')) + chunk(b'IEND', b'')


@tag('integration', 'RF04')
@override_settings(MEDIA_ROOT=MEDIA)
class UploadedFileTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.org = make_organization('Corredora archivos')
        cls.portfolio = build_portfolio(cls.org, 'f')
        cls.user = make_member(cls.org, 'titular', role='MASTER')

    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(MEDIA, ignore_errors=True)

    def setUp(self):
        self.client = APIClient()
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {AccessToken.for_user(self.user)}')
        uf = mock.patch('core.uf_utils.get_uf_value', return_value=40000.0)
        uf.start()
        self.addCleanup(uf.stop)

    def upload_photo(self, name, content, content_type='image/png'):
        return self.client.post(reverse('propertyimage-list'), {
            'property': str(self.portfolio['property'].public_id),
            'image': SimpleUploadedFile(name, content, content_type=content_type),
        }, format='multipart')

    def test_a_real_image_is_accepted_and_stored_inside_the_media_folder(self):
        response = self.upload_photo('frente.png', png())
        self.assertEqual(response.status_code, 201, response.data)
        stored = PropertyImage.objects.get(public_id=response.data['id'])
        self.assertTrue(Path(stored.image.path).resolve().is_relative_to(Path(MEDIA).resolve()))

    def test_something_that_is_not_an_image_is_rejected(self):
        for name, content, content_type in [
            ('foto.jpg', b'%PDF-1.4 esto es un pdf', 'image/jpeg'),
            ('foto.png', b'MZ\x90\x00 un ejecutable', 'image/png'),
            ('foto.png', b'', 'image/png'),
            ('foto.svg', b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', 'image/svg+xml'),
        ]:
            with self.subTest(name=name, start=content[:8]):
                response = self.upload_photo(name, content, content_type)
                self.assertEqual(response.status_code, 400, response.data)
                self.assertIn('image', response.data)

    def test_an_image_declaring_huge_dimensions_is_rejected_without_a_500(self):
        response = self.upload_photo('bomba.png', png_declaring(60_000, 60_000))
        self.assertEqual(response.status_code, 400)

    def test_a_name_with_dot_dot_stays_inside_the_media_folder(self):
        for name in ('../../etc/passwd.png', '..\\..\\windows\\win.png', '/abs/foto.png'):
            with self.subTest(name=name):
                response = self.upload_photo(name, png())
                self.assertEqual(response.status_code, 201, response.data)
                path = Path(PropertyImage.objects.get(public_id=response.data['id']).image.path).resolve()
                self.assertTrue(path.is_relative_to(Path(MEDIA).resolve()), path)
                self.assertNotIn('..', PropertyImage.objects.get(public_id=response.data['id']).image.name)

    def test_an_expense_receipt_must_be_an_image(self):
        base = {'property': str(self.portfolio['property'].public_id), 'description': 'Gasfiter',
                'category': 'Reparación', 'amount': 45_000, 'date': str(date(2026, 1, 10))}
        bad = self.client.post(reverse('expense-list'), {
            **base, 'invoice_image': SimpleUploadedFile('boleta.pdf', b'%PDF-1.4', content_type='application/pdf'),
        }, format='multipart')
        self.assertEqual(bad.status_code, 400, bad.data)
        good = self.client.post(reverse('expense-list'), {
            **base, 'invoice_image': SimpleUploadedFile('boleta.png', png(), content_type='image/png'),
        }, format='multipart')
        self.assertEqual(good.status_code, 201, good.data)
        self.assertTrue(Expense.objects.get(public_id=good.data['id']).invoice_image.name.startswith('expenses/'))
