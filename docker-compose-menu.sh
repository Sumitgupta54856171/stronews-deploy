#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$ROOT/deploy/.env"
COMPOSE=(docker compose --project-directory "$ROOT" --project-name stronews --env-file "$ENV_FILE" --file "$ROOT/deploy/compose.yaml")

if [[ ! -f "$ENV_FILE" ]]; then
  printf 'Create deploy/.env from deploy/.env.example and add your secrets first.\n' >&2
  exit 1
fi

while true; do
  printf '\nStronews Compose\n1) Run Compose\n2) Update Docker image\n3) Restart Compose\n4) Stop Compose\n5) Quit\nChoice: '
  read -r choice
  case "$choice" in
    1) "${COMPOSE[@]}" up --detach --pull always --wait ;;
    2) "${COMPOSE[@]}" pull web publication && "${COMPOSE[@]}" up --detach --no-build --force-recreate web publication ;;
    3) "${COMPOSE[@]}" restart ;;
    4) "${COMPOSE[@]}" down ;;
    5) exit 0 ;;
    *) printf 'Choose 1, 2, 3, 4, or 5.\n' ;;
  esac
done
