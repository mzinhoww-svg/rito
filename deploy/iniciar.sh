#!/bin/sh
# Sobe a API (porta interna) e o Caddy (porta pública $PORT). Se um dos dois cair, o contêiner cai e o PaaS reinicia.
set -e
mkdir -p "$RITO_DADOS"
export DOCS_PASTA="${DOCS_PASTA:-$RITO_DADOS/documentos}"
export WA_PASTA="${WA_PASTA:-$RITO_DADOS/whatsapp-sessoes}"
cd /srv/rito/api
if [ "${RITO_SEED_DEMO:-0}" = "1" ]; then
  SEED_CONFIRMA=1 node scripts/seed.js || echo "seed: falhou ou já aplicado"
fi
PORT="$API_PORTA" node server.js &
API_PID=$!
caddy run --config /etc/caddy/Caddyfile --adapter caddyfile &
CADDY_PID=$!
trap 'kill $API_PID $CADDY_PID 2>/dev/null' TERM INT
while kill -0 $API_PID 2>/dev/null && kill -0 $CADDY_PID 2>/dev/null; do sleep 5; done
kill $API_PID $CADDY_PID 2>/dev/null || true
exit 1
