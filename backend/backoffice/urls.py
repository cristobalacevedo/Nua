"""API de la consola, montada en api/backoffice/ (aparte del router de la app de la corredora)."""
from django.urls import include, path
from rest_framework.routers import SimpleRouter

from . import api, views

router = SimpleRouter()
router.register(r'organizations', api.OrganizationViewSet, basename='organization')
router.register(r'plans', api.PlanViewSet, basename='plan')
router.register(r'audit', api.AuditViewSet, basename='audit')
router.register(r'staff', api.StaffViewSet, basename='staff')

app_name = 'backoffice'

urlpatterns = [
    path('auth/login/', views.LoginView.as_view(), name='login'),
    path('auth/mfa/', views.MfaView.as_view(), name='mfa'),
    path('auth/mfa/enroll/', views.EnrollView.as_view(), name='mfa-enroll'),
    path('auth/refresh/', views.RefreshView.as_view(), name='refresh'),
    path('auth/logout/', views.LogoutView.as_view(), name='logout'),
    path('auth/activate/check/', views.StaffActivationCheckView.as_view(), name='activate-check'),
    path('auth/activate/', views.StaffActivateView.as_view(), name='activate'),
    path('me/', views.MeView.as_view(), name='me'),
    path('me/change-password/', views.MeChangePasswordView.as_view(), name='me-change-password'),
    path('me/recovery-codes/', views.MeRecoveryCodesView.as_view(), name='me-recovery-codes'),
    path('summary/', api.SummaryView.as_view(), name='summary'),
    path('regions/', api.RegionsView.as_view(), name='regions'),
    path('', include(router.urls)),
]
