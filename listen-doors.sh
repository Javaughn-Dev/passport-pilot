#!/usr/bin/env bash
# At the car: listen for door and lock messages through the Panlong. Sends nothing to Home Assistant.
set -eu
cd -- "$(dirname -- "$0")"
if [[ -z "${CONTAINER_ID:-}" ]]; then
    exec distrobox enter pilot -- bash ./listen-doors.sh
fi
if [[ -z "${OBD_BLUETOOTH_ADDRESS:-}" && -f local/obd-address ]]; then
    read -r OBD_BLUETOOTH_ADDRESS < local/obd-address
    export OBD_BLUETOOTH_ADDRESS
fi
exec python3 bridge/listen_doors.py
