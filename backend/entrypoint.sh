#!/bin/sh
set -e

echo "Esperando a que la base de datos PostgreSQL ($DB_HOST:$DB_PORT) esté lista..."
while ! nc -z "$DB_HOST" "$DB_PORT"; do
  sleep 1
done
echo "PostgreSQL está listo."

echo "Ejecutando migraciones de base de datos..."
python manage.py migrate --noinput

# En producción (DEBUG distinto de True) nginx sirve /static/ desde el volumen compartido.
if [ "$DEBUG" != "True" ]; then
  echo "Reuniendo archivos estáticos..."
  python manage.py collectstatic --noinput
fi

# RLS (organizations/rls.py): la app corre con el rol nua_app, sujeto a la seguridad por fila. Las
# migraciones de arriba y los "docker compose exec backend python manage.py ..." siguen con el dueño.
if [ -n "$DB_APP_PASSWORD" ]; then
  python manage.py db_app_role
  export DB_USER=nua_app DB_PASSWORD="$DB_APP_PASSWORD"
fi

exec "$@"
