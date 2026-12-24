from django.contrib import admin
from django.urls import path, include
from django.conf import settings
from rest_framework.routers import DefaultRouter

from accounts.views import (
    ActivateView, ActivationCheckView, AppTokenRefreshView, CustomTokenObtainPairView, UserViewSet,
)
from ml.views import RiskAssessmentViewSet
from organizations.files import MediaView
from organizations.views import OrganizationView, TransferOwnershipView
from core.views import (
    CountryViewSet, RegionViewSet, TownViewSet, BankViewSet, 
    BankAccountTypeViewSet, NotificationViewSet, health_check, uf_value
)
from people.views import PersonViewSet, LandlordViewSet, TenantViewSet
from properties.views import (
    PropertyViewSet, PropertyTypeViewSet, RentalViewSet, 
    PropertyImageViewSet, PaymentViewSet, DashboardViewSet, ExpenseViewSet
)
from documents.views import DocumentViewSet
from reconciliation.views import BankMovementViewSet, BankStatementViewSet

router = DefaultRouter()

# Accounts
router.register(r'users', UserViewSet, basename='user')

# Core
router.register(r'countries', CountryViewSet, basename='country')
router.register(r'regions', RegionViewSet, basename='region')
router.register(r'towns', TownViewSet, basename='town')
router.register(r'banks', BankViewSet, basename='bank')
router.register(r'bank-account-types', BankAccountTypeViewSet, basename='bankaccounttype')
router.register(r'notifications', NotificationViewSet, basename='notification')

# People
router.register(r'people', PersonViewSet, basename='person')
router.register(r'landlords', LandlordViewSet, basename='landlord')
router.register(r'tenants', TenantViewSet, basename='tenant')

# Properties
router.register(r'properties', PropertyViewSet, basename='property')
router.register(r'property-types', PropertyTypeViewSet, basename='propertytype')
router.register(r'property-images', PropertyImageViewSet, basename='propertyimage')
router.register(r'rentals', RentalViewSet, basename='rental')
router.register(r'payments', PaymentViewSet, basename='payment')
router.register(r'expenses', ExpenseViewSet, basename='expense')
router.register(r'dashboard-stats', DashboardViewSet, basename='dashboard-stats')
router.register(r'risk-assessments', RiskAssessmentViewSet, basename='risk-assessment')

# Conciliación por cartola (RF07)
router.register(r'bank-statements', BankStatementViewSet, basename='bank-statement')
router.register(r'bank-movements', BankMovementViewSet, basename='bank-movement')

# Comprobantes y liquidaciones (RF08)
router.register(r'documents', DocumentViewSet, basename='document')

from rest_framework_simplejwt.views import TokenBlacklistView
from drf_spectacular.views import SpectacularAPIView, SpectacularRedocView, SpectacularSwaggerView

urlpatterns = [
    path('api/health/', health_check, name='health_check'),
    path('api/uf/', uf_value, name='uf_value'),
    path('api/auth/login/', CustomTokenObtainPairView.as_view(), name='token_obtain_pair'),
    path('api/auth/refresh/', AppTokenRefreshView.as_view(), name='token_refresh'),
    path('api/auth/logout/', TokenBlacklistView.as_view(), name='token_blacklist'),
    path('api/auth/activate/', ActivateView.as_view(), name='activate'),
    path('api/auth/activate/check/', ActivationCheckView.as_view(), name='activate-check'),
    # Consola de plataforma: su propia autenticación (tokens backoffice_*, MFA) y sus permisos.
    path('api/backoffice/', include('backoffice.urls')),
    path('api/scoring/', include('ml.urls')),
    path('api/organization/', OrganizationView.as_view(), name='organization'),
    path('api/organization/transfer-ownership/', TransferOwnershipView.as_view(), name='organization-transfer-ownership'),
    path('api/', include(router.urls)),
    # Fotos, boletas y logo: solo con sesión (DEF-19, organizations/files.py).
    path('media/<path:path>', MediaView.as_view(), name='media'),
]

# En producción el admin y la documentación de la API se apagan (settings.DJANGO_ADMIN_ENABLED y
# API_DOCS_ENABLED; por defecto, prendidos solo con DEBUG).
if settings.DJANGO_ADMIN_ENABLED:
    urlpatterns.insert(0, path('admin/', admin.site.urls))
if settings.API_DOCS_ENABLED:
    urlpatterns += [
        path('api/schema/', SpectacularAPIView.as_view(), name='schema'),
        path('api/docs/', SpectacularSwaggerView.as_view(url_name='schema'), name='swagger-ui'),
        path('api/redoc/', SpectacularRedocView.as_view(url_name='schema'), name='redoc'),
    ]
