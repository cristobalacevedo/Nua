"""La autenticación de la consola en el esquema OpenAPI (Swagger): un bearer propio, distinto del de la app."""
from drf_spectacular.extensions import OpenApiAuthenticationExtension


class BackofficeJWTScheme(OpenApiAuthenticationExtension):
    target_class = 'backoffice.authentication.BackofficeJWTAuthentication'
    name = 'backofficeJWT'

    def get_security_definition(self, auto_schema):
        return {'type': 'http', 'scheme': 'bearer', 'bearerFormat': 'JWT',
                'description': "Token backoffice_access de la consola (15 minutos). Se obtiene con auth/login/ y auth/mfa/."}


class AgencyJWTScheme(OpenApiAuthenticationExtension):
    target_class = 'accounts.authentication.UserTimezoneJWTAuthentication'
    name = 'jwtAuth'

    def get_security_definition(self, auto_schema):
        return {'type': 'http', 'scheme': 'bearer', 'bearerFormat': 'JWT',
                'description': "Token access de la app de la corredora (api/auth/login/ con correo y contraseña)."}
