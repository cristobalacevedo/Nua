from django.apps import AppConfig
import logging

logger = logging.getLogger(__name__)

class MlConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'ml'
    verbose_name = 'Machine Learning & Predictive Scoring'

    def ready(self):
        # Precargar el modelo en memoria al arrancar la aplicación
        try:
            from .services import ScoringService
            ScoringService.get_instance()
            logger.info("Modelo de Machine Learning de morosidad precargado exitosamente en memoria.")
        except Exception as e:
            logger.warning(f"No se pudo precargar el modelo ML al inicio: {e}")
