from django.contrib.auth import get_user_model
from django.contrib.auth.backends import ModelBackend


class EmailBackend(ModelBackend):
    """
    Ingreso con el correo (B11, plan de la consola, sección 4.2). El correo es único en toda la
    plataforma sin importar mayúsculas (constraint unique_user_email_ci). El nombre de usuario queda
    como identificador interno: el admin de Django sigue usando ModelBackend con él.
    """

    def authenticate(self, request, email=None, password=None, **kwargs):
        if not email or password is None:
            return None
        User = get_user_model()
        try:
            user = User._default_manager.get(email__iexact=email.strip())
        except User.DoesNotExist:
            # Mismo trabajo que con un correo existente, para no revelar cuáles existen por el tiempo.
            User().set_password(password)
            return None
        if user.check_password(password) and self.user_can_authenticate(user):
            return user
        return None
