#!/usr/bin/env bash
set -euo pipefail

machine="$(uname -m)"
case "$machine" in
  x86_64) cloudflared_arch=amd64 ;;
  aarch64) cloudflared_arch=arm64 ;;
  *) printf 'Unsupported architecture: %s\n' "$machine" >&2; exit 1 ;;
esac

download_dir="$(mktemp -d)"
trap 'rm -rf -- "$download_dir"' EXIT

sudo dnf install -y docker
sudo systemctl enable --now docker

compose_dir=/usr/local/lib/docker/cli-plugins
curl -fSL \
  "https://github.com/docker/compose/releases/latest/download/docker-compose-linux-${machine}" \
  -o "$download_dir/docker-compose"
sudo install -d "$compose_dir"
sudo install -m 755 "$download_dir/docker-compose" "$compose_dir/docker-compose"

docker --version
docker compose version

curl -fSL \
  "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-${cloudflared_arch}" \
  -o "$download_dir/cloudflared"
sudo install -m 755 "$download_dir/cloudflared" /usr/local/bin/cloudflared
cloudflared --version

sudo dnf install -y git nano tmux
git --version