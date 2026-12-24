#!/usr/bin/env bash
set -euo pipefail

CONFIG_DIR="${HOME}/.cloudflared"
CONFIG_FILE="$CONFIG_DIR/tool.yml"
mkdir -p "$CONFIG_DIR"
chmod 700 "$CONFIG_DIR"

cat > "$CONFIG_FILE" <<'YAML'
tunnel: cc99a5f3-8c80-4c71-af99-189ebde554f7

ingress:
  - hostname: stronews.cv
    service: http://127.0.0.1:3004
  - service: http_status:404
YAML
chmod 600 "$CONFIG_FILE"

cat <<'INFO'
Cloudflare config created at ~/.cloudflared/tool.yml

After adding your token, run:
cloudflared tunnel --config ~/.cloudflared/tool.yml run --token YOUR_TOKEN
INFO
