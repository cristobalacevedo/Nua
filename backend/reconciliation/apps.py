from django.apps import AppConfig


class ReconciliationConfig(AppConfig):
    name = 'reconciliation'
    verbose_name = 'Conciliación bancaria'

    def ready(self):
        from . import signals  # noqa: F401  (registra los receivers)
