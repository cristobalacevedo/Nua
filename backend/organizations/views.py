from rest_framework import generics
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated

from accounts.permissions import IsAdminRoleOrReadOnly
from .scoping import IsOrganizationMember
from .serializers import OrganizationSerializer


class OrganizationView(generics.RetrieveUpdateAPIView):
    """
    GET y PATCH de la corredora del usuario (api/organization/). Todos la leen; el titular y los
    administradores la editan. El objeto es siempre la corredora de quien pide: no hay id en la URL.
    El logo se sube como multipart.
    """

    serializer_class = OrganizationSerializer
    permission_classes = [IsAuthenticated, IsOrganizationMember, IsAdminRoleOrReadOnly]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get_object(self):
        organization = self.request.user.organization
        self.check_object_permissions(self.request, organization)
        return organization
