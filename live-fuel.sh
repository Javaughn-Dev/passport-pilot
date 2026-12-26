#!/usr/bin/env bash
# Send real, read-only fuel and engine readings to Home Assistant until Ctrl+C.
# Nothing is sent until the first reading is confirmed against the dash.
# "bash live-fuel.sh --check" tests only the Home Assistant side, without the car.
set -eu
cd -- "$(dirname -- "$0")"
if [[ $# -gt 1 || ( $# -eq 1 && "$1" != "--check" ) ]]; then
    echo "Usage: bash live-fuel.sh [--check]" >&2
    exit 2
fi
if [[ -z "${CONTAINER_ID:-}" ]]; then
    exec distrobox enter pilot -- bash ./live-fuel.sh "$@"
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
echo "1/2 Checking Home Assistant's broker (no vehicle needed)..."
"$python" bridge/fuel_bridge.py --mqtt --discover-live
if [[ "${1:-}" == "--check" ]]; then
    echo "Ready. The car was not contacted and no fuel reading was sent."
    exit 0
fi
if [[ -z "${OBD_BLUETOOTH_ADDRESS:-}" && -f local/obd-address ]]; then
    read -r OBD_BLUETOOTH_ADDRESS < local/obd-address
    export OBD_BLUETOOTH_ADDRESS
fi
echo "2/2 Connecting to the Passport (read-only). Press Ctrl+C to stop."
exec "$python" bridge/fuel_bridge.py --live --bluetooth --mqtt --confirm
