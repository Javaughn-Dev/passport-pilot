#!/usr/bin/env bash
# One live reading on the owner's laptop, using the verified Panlong adapter.
set -eu
cd -- "$(dirname -- "$0")"
if [[ -z "${CONTAINER_ID:-}" ]]; then
    exec distrobox enter --no-tty pilot -- bash ./read-fuel.sh
fi
if [[ -z "${OBD_BLUETOOTH_ADDRESS:-}" && -f local/obd-address ]]; then
    read -r OBD_BLUETOOTH_ADDRESS < local/obd-address
    export OBD_BLUETOOTH_ADDRESS
fi
exec python3 bridge/fuel_bridge.py --live --bluetooth --once
