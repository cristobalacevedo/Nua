#!/bin/sh
# Lista de IP permitidas para la consola (CONSOLE_ALLOWED_IPS, separadas por espacios o comas; acepta
# rangos CIDR). Vacía: sin restricción. La imagen oficial de nginx corre este script al arrancar.
set -e
out=/etc/nginx/snippets/consola-ips.conf
echo "# Generado por 40-consola-ips.sh" > "$out"
if [ -n "$CONSOLE_ALLOWED_IPS" ]; then
  for ip in $(echo "$CONSOLE_ALLOWED_IPS" | tr ',' ' '); do
    echo "allow $ip;" >> "$out"
  done
  echo "deny all;" >> "$out"
fi
