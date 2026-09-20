import os
import django

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'nua_backend.settings')
django.setup()

from django.test import RequestFactory
from properties.views import PropertyViewSet

factory = RequestFactory()
request = factory.get('/api/properties/')
view = PropertyViewSet.as_view({'get': 'list'})

try:
    response = view(request)
    response.render()
    print("SUCCESS")
except Exception as e:
    import traceback
    traceback.print_exc()
