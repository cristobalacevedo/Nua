#!/bin/sh
set -e

echo "Esperando a que la base de datos PostgreSQL ($DB_HOST:$DB_PORT) esté lista..."
while ! nc -z "$DB_HOST" "$DB_PORT"; do
  sleep 1
done
echo "PostgreSQL está listo."

echo "Ejecutando migraciones de base de datos..."
python manage.py migrate --noinput

exec "$@"
