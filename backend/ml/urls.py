from django.urls import path
from .views import ScoringPredictView, ScoringOptionsView

app_name = 'ml'

urlpatterns = [
    path('predict/', ScoringPredictView.as_view(), name='scoring-predict'),
    path('options/', ScoringOptionsView.as_view(), name='scoring-options'),
]
