"""API de la consola, montada en api/backoffice/ (aparte del router de la app de la corredora)."""
from django.urls import path

from . import views

app_name = 'backoffice'

urlpatterns = [
    path('auth/login/', views.LoginView.as_view(), name='login'),
    path('auth/mfa/', views.MfaView.as_view(), name='mfa'),
    path('auth/mfa/enroll/', views.EnrollView.as_view(), name='mfa-enroll'),
    path('auth/refresh/', views.RefreshView.as_view(), name='refresh'),
    path('auth/logout/', views.LogoutView.as_view(), name='logout'),
    path('me/', views.MeView.as_view(), name='me'),
]
