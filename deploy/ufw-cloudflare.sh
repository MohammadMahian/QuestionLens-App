#!/usr/bin/env bash
# Optional: open ports 80/443 only to Cloudflare, so nobody can reach the site by the VPS IP directly.
# Run as root after Cloudflare proxying (orange cloud) works:  sudo bash deploy/ufw-cloudflare.sh
# Run it again every few months: Cloudflare sometimes adds new IP ranges (https://www.cloudflare.com/ips/).
# Undo:  sudo ufw allow 80/tcp && sudo ufw allow 443/tcp  (then delete the "cloudflare" rules)
set -euo pipefail
umask 077

[ "$(id -u)" = 0 ] || { echo "run with sudo" >&2; exit 1; }
V4="$(curl -fsS https://www.cloudflare.com/ips-v4)"
V6="$(curl -fsS https://www.cloudflare.com/ips-v6)"
[ -n "$V4" ] && [ -n "$V6" ] || { echo "could not download the Cloudflare IP list" >&2; exit 1; }

for ip in $V4 $V6; do
  ufw allow proto tcp from "$ip" to any port 80,443 comment cloudflare >/dev/null
done
# remove the open-to-everyone rules (keep SSH as it is)
ufw --force delete allow 80/tcp >/dev/null 2>&1 || true
ufw --force delete allow 443/tcp >/dev/null 2>&1 || true
ufw --force delete allow 'Caddy Full' >/dev/null 2>&1 || true
ufw reload >/dev/null
ufw status numbered
