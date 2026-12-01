#!/usr/bin/env sh
# Генерирует самоподписанный сертификат для localhost в ./certs
# (fullchain.pem + privkey.pem — имена, которые ожидает nginx.https.conf).
# Только для разработки: браузер покажет предупреждение о недоверенном сертификате.
set -eu

cd "$(dirname "$0")/.."
mkdir -p certs

openssl req -x509 -nodes -newkey rsa:2048 -days 365 \
  -keyout certs/privkey.pem \
  -out certs/fullchain.pem \
  -subj "/CN=localhost" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"

chmod 600 certs/privkey.pem
echo "Готово: certs/fullchain.pem и certs/privkey.pem"
