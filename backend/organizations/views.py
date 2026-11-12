from django.db import transaction
from rest_framework import generics, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import RoleChoices
from accounts.permissions import IsAdminRoleOrReadOnly, is_titular
from .models import Organization
from .scoping import IsOrganizationMember
from .serializers import OrganizationSerializer, TransferOwnershipSerializer


class OrganizationView(generics.RetrieveUpdateAPIView):
    """
    GET y PATCH de la corredora del usuario (api/organization/). Todos la leen; el titular y los
    administradores la editan (también el modo de acceso a las propiedades). El objeto es siempre la
    corredora de quien pide: no hay id en la URL. El logo se sube como multipart.
    """

    serializer_class = OrganizationSerializer
    permission_classes = [IsAuthenticated, IsOrganizationMember, IsAdminRoleOrReadOnly]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get_object(self):
        organization = self.request.user.organization
        self.check_object_permissions(self.request, organization)
        return organization


class TransferOwnershipView(APIView):
    """
    POST api/organization/transfer-ownership/ {new_titular, password}: el titular de una persona
    jurídica entrega la titularidad y queda como Administrador (plan, sección 4.2). Cuando el titular
    no puede hacerlo, lo hará el staff de Nua desde la consola, con verificación de identidad.
    """

    permission_classes = [IsAuthenticated, IsOrganizationMember]

    def post(self, request):
        user = request.user
        if not is_titular(user):
            raise PermissionDenied("Solo el titular de la corredora puede transferir la titularidad.")
        if user.organization.is_natural:
            raise PermissionDenied("Una corredora persona natural tiene un solo usuario: no hay a quién transferirla.")
        serializer = TransferOwnershipSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        new_titular = serializer.validated_data['new_titular']
        with transaction.atomic():
            Organization.objects.select_for_update().get(pk=user.organization_id)
            # En este orden: la restricción one_titular_per_organization no admite dos titulares.
            user.role = RoleChoices.ADMIN
            user.save(update_fields=['role'])
            new_titular.role = RoleChoices.MASTER
            new_titular.save(update_fields=['role'])
        return Response({'titular': new_titular.pk,
                         'detail': f"{new_titular.get_full_name() or new_titular.email} es ahora el titular."},
                        status=status.HTTP_200_OK)
