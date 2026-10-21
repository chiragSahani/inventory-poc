#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu droplet that runs both the API and Caddy.
# Run as root from the repo root:  ssh root@HOST 'bash -s' < deploy/provision.sh "$(cat ~/.ssh/inventory_deploy.pub)"
# Then copy deploy/Caddyfile, deploy/inventory-api.service and the filled server.env (see README steps in the PR).
set -euo pipefail

pubkey="$1"

apt-get update
apt-get install -y curl gnupg debian-keyring debian-archive-keyring apt-transport-https ufw unattended-upgrades

# Node 22 (NodeSource)
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
# Caddy (official repo)
curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt > /etc/apt/sources.list.d/caddy-stable.list
apt-get update
apt-get install -y nodejs caddy

# Small droplets run out of memory without swap.
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

id deploy >/dev/null 2>&1 || adduser --disabled-password --gecos "" deploy
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
grep -qxF "$pubkey" /home/deploy/.ssh/authorized_keys 2>/dev/null || echo "$pubkey" >> /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys && chmod 600 /home/deploy/.ssh/authorized_keys

# release-api.sh needs exactly these two, nothing else.
cat > /etc/sudoers.d/deploy <<'EOF'
deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart inventory-api, /usr/bin/journalctl -u inventory-api -n 50 --no-pager
EOF
chmod 440 /etc/sudoers.d/deploy

install -d -o deploy -g deploy /srv/inventory /srv/inventory/releases /srv/inventory-web
# CI writes server.env here from the SERVER_ENV secret.
install -d -m 700 -o deploy -g deploy /etc/inventory

# Keys only; sshd takes the first value it sees, so this file must sort before 50-cloud-init.conf.
cat > /etc/ssh/sshd_config.d/00-hardening.conf <<'EOF'
PermitRootLogin prohibit-password
PasswordAuthentication no
KbdInteractiveAuthentication no
X11Forwarding no
MaxAuthTries 3
EOF
sshd -t && systemctl reload ssh

ufw limit OpenSSH
ufw allow 80,443/tcp
ufw --force enable

echo "Provisioned."
