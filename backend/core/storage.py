"""
Archivos cifrados en el disco (RNF01): la cartola del banco trae cuentas, RUT y nombres. Se cifran con las
mismas claves que los campos (core/encryption.py) al guardarlos y se descifran al abrirlos.
"""
from django.core.files.base import ContentFile
from django.core.files.storage import FileSystemStorage

from .encryption import decrypt_bytes, encrypt_bytes

MAGIC = b'NUA-ENC1'


class EncryptedFileSystemStorage(FileSystemStorage):
    def _save(self, name, content):
        content.seek(0)
        return super()._save(name, ContentFile(MAGIC + encrypt_bytes(content.read())))

    def _open(self, name, mode='rb'):
        with super()._open(name, 'rb') as stored:
            data = stored.read()
        # Un archivo sin la marca es anterior al cifrado (manage.py encrypt_fields lo cifra).
        return ContentFile(decrypt_bytes(data[len(MAGIC):]) if data.startswith(MAGIC) else data, name=name)

    def rewrite(self, name):
        """Vuelve a cifrar un archivo con la clave vigente, en su mismo lugar."""
        with self._open(name) as content:
            data = content.read()
        with open(self.path(name), 'wb') as target:
            target.write(MAGIC + encrypt_bytes(data))


def encrypted_storage():
    """Como función, para que la migración no fije la configuración del almacenamiento."""
    return EncryptedFileSystemStorage()
