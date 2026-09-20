import os
import django

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'nua_backend.settings')
django.setup()

from django.apps import apps
from django.db.utils import OperationalError

failed_models = []

for model in apps.get_models():
    # Only check models that Django manages and aren't abstract
    if not model._meta.managed or model._meta.abstract:
        continue
        
    try:
        # Force evaluation of the query to ensure all columns exist
        list(model.objects.all()[:1])
    except OperationalError as e:
        print(f"Missing column or table in {model.__name__}: {e}")
        failed_models.append(model.__name__)
    except Exception as e:
        print(f"Other error in {model.__name__}: {e}")
        failed_models.append(model.__name__)

if not failed_models:
    print("ALL MODELS SCHEMA VERIFIED.")
else:
    print(f"FAILED MODELS: {failed_models}")
