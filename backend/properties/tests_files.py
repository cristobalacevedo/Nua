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


@tag('integration', 'regression', 'DEF-19', 'RF11', 'RNF01')
@override_settings(MEDIA_ROOT=MEDIA, MEDIA_ACCEL_PREFIX='')
class ServedFileTests(TestCase):
    """DEF-19: `/media/` entregaba cualquier foto o boleta a quien tuviera la URL (organizations/files.py)."""

    @classmethod
    def setUpTestData(cls):
        cls.org = make_organization('Corredora fotos', property_access='assigned')
        cls.titular = make_member(cls.org, 'fotos-titular', role='MASTER')
        cls.agent = make_member(cls.org, 'fotos-corredor', role='USER')
        cls.other_agent = make_member(cls.org, 'fotos-otro', role='USER')
        cls.portfolio = build_portfolio(cls.org, 'm', agent=cls.agent)
        other = make_organization('Corredora ajena')
        cls.stranger = make_member(other, 'fotos-ajeno', role='MASTER')

    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(MEDIA, ignore_errors=True)

    def setUp(self):
        prop, expense = self.portfolio['property'], self.portfolio['expense']
        self.photo = PropertyImage.objects.create(property=prop, image=SimpleUploadedFile('f.png', png(), 'image/png'))
        expense.invoice_image = SimpleUploadedFile('b.png', png(), 'image/png')
        expense.save()
        self.org.logo = SimpleUploadedFile('l.png', png(), 'image/png')
        self.org.save()
        self.expense = expense

    def get(self, url, user=None, **extra):
        client = APIClient()
        if user:
            client.credentials(HTTP_AUTHORIZATION=f'Bearer {AccessToken.for_user(user)}')
        return client.get(url, **extra)

    def test_without_a_session_nothing_is_served(self):
        for stored in (self.photo.image, self.expense.invoice_image, self.org.logo):
            with self.subTest(file=stored.name):
                self.assertEqual(self.get(stored.url).status_code, 401)

    def test_each_person_gets_only_what_they_can_see(self):
        cases = {
            self.titular: (200, 200, 200),
            self.agent: (200, 200, 200),
            self.other_agent: (404, 404, 200),  # "solo las propias": ve el logo, no lo de otro corredor
            self.stranger: (404, 404, 404),
        }
        for user, expected in cases.items():
            files = (self.photo.image, self.expense.invoice_image, self.org.logo)
            with self.subTest(user=user.username):
                self.assertEqual(tuple(self.get(stored.url, user).status_code for stored in files), expected)

    def test_the_file_arrives_whole_and_private(self):
        response = self.get(self.photo.image.url, self.titular, HTTP_ACCEPT='image/avif,image/*,*/*;q=0.8')
        self.assertEqual(b''.join(response.streaming_content), png())
        self.assertEqual(response['Content-Type'], 'image/png')
        self.assertTrue(response['Cache-Control'].startswith('private'))

    def test_what_belongs_to_no_record_is_not_found(self):
        loose = Path(MEDIA) / 'suelto.png'
        loose.write_bytes(png())
        for path in ('suelto.png', 'no-existe.png', '../nua_backend/settings.py', '%2e%2e/manage.py'):
            with self.subTest(path=path):
                self.assertEqual(self.get(f'/media/{path}', self.titular).status_code, 404)
        url = self.expense.invoice_image.url
        self.expense.delete()  # eliminado: la boleta queda guardada, pero ya no se ve
        self.assertEqual(self.get(url, self.titular).status_code, 404)

    @override_settings(MEDIA_ACCEL_PREFIX='/_media/')
    def test_in_production_nginx_delivers_it(self):
        response = self.get(self.photo.image.url, self.titular)
        self.assertEqual((response.status_code, response.content), (200, b''))
        self.assertEqual(response['X-Accel-Redirect'], f'/_media/{self.photo.image.name}')
