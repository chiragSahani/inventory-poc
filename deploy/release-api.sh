#!/usr/bin/env bash
# Runs on the API droplet as `deploy`. Unpacks /tmp/server.tgz as a new release, switches to it,
# and switches back if the API does not report ready.
set -euo pipefail

sha="$1"
root=/srv/inventory
release="$root/releases/$sha"
previous="$(readlink -f "$root/current" || true)"

rm -rf "$release"
mkdir -p "$release"
tar -xzf /tmp/server.tgz -C "$release"
rm -f /tmp/server.tgz

switch_to() {
  ln -sfn "$1" "$root/current.next"
  mv -Tf "$root/current.next" "$root/current"
  sudo /usr/bin/systemctl restart inventory-api
}

ready() {
  for _ in $(seq 1 30); do
    curl -fsS http://127.0.0.1:3000/readyz >/dev/null 2>&1 && return 0
    sleep 2
  done
  return 1
}

switch_to "$release"
if ! ready; then
  echo "New release did not become ready; rolling back." >&2
  sudo /usr/bin/journalctl -u inventory-api -n 50 --no-pager >&2 || true
  if [ -n "$previous" ] && [ -d "$previous" ]; then switch_to "$previous"; fi
  exit 1
fi

# Keep the last 5 releases.
ls -1dt "$root"/releases/*/ | tail -n +6 | xargs -r rm -rf
echo "Released $sha"
