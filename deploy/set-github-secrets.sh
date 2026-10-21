#!/usr/bin/env bash
# Stores the production server env as the SERVER_ENV secret of the production environment; CI writes it to /etc/inventory/server.env on every deploy.
# DB and mail credentials come from server/.env, production settings from ~/inventory-server.env. Never prints values.
# Run from the repo root:  bash deploy/set-github-secrets.sh
set -euo pipefail

src=server/.env
prod="${1:-$HOME/inventory-server.env}"

value() { grep -E "^$1=" "$2" | tail -1 | cut -d= -f2-; }

env_out="$(
  grep -E '^(MONGO_URI|SMTP_HOST|SMTP_USER|SMTP_PASS|MAIL_FROM|MAIL_REPLY_TO)=' "$src"
  grep -E '^(NODE_ENV|PORT|JWT_SECRET|WEB_ORIGIN|TRUST_PROXY|LOG_LEVEL)=' "$prod"
  # DigitalOcean blocks outbound 25/465/587 on new droplets; Resend also listens on 2587.
  if [ "$(value SMTP_HOST "$src")" = "smtp.resend.com" ]; then
    echo "SMTP_PORT=2587"
  else
    echo "Warning: SMTP host is not Resend; keeping its port, which DigitalOcean may block." >&2
    grep -E '^SMTP_PORT=' "$src"
  fi
)"

for key in MONGO_URI JWT_SECRET WEB_ORIGIN SMTP_HOST SMTP_PASS MAIL_FROM; do
  v="$(printf '%s\n' "$env_out" | grep -E "^$key=" | cut -d= -f2- || true)"
  if [ -z "$v" ] || [ "$v" = "CHANGE_ME" ]; then
    echo "Missing $key; fill it in first." >&2
    exit 1
  fi
done

printf '%s\n' "$env_out" | gh secret set SERVER_ENV --env production
echo "SERVER_ENV set with keys:"
printf '%s\n' "$env_out" | cut -d= -f1 | paste -sd' ' -
