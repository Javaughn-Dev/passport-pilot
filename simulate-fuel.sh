#!/usr/bin/env bash
# Keep the Home Assistant simulation gauge updated until Ctrl+C.
set -eu
cd -- "$(dirname -- "$0")"
if [[ -z "${CONTAINER_ID:-}" ]]; then
    exec distrobox enter pilot -- bash ./simulate-fuel.sh
fi
if [[ ! -f .env ]]; then
    echo "Configure the MQTT login in .env first. See README.md." >&2
    exit 1
fi
python=.venv/bin/python
if [[ ! -x "$python" ]]; then
    python="$HOME/Projects/passport/.venv/bin/python"
fi
set -a
source ./.env
set +a
echo "Simulated fuel only: 62% every 30 seconds. Press Ctrl+C to stop."
exec "$python" bridge/fuel_bridge.py --mqtt
