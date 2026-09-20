import os
import django

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'nua_backend.settings')
django.setup()

from django.db import connection

try:
    with connection.cursor() as cursor:
        cursor.execute("ALTER TABLE properties_property ADD COLUMN is_uf tinyint(1) NOT NULL DEFAULT 0;")
        print("Column is_uf added successfully.")
except Exception as e:
    print("Error:", e)
