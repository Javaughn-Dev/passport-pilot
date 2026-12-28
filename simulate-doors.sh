#!/usr/bin/env bash
# Open, close, lock and unlock a pretend car, to try the app and notifications. No car needed.
set -eu
cd -- "$(dirname -- "$0")"
if [[ -z "${CONTAINER_ID:-}" ]]; then
    exec distrobox enter pilot -- bash ./simulate-doors.sh "$@"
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
exec "$python" bridge/simulate_doors.py
