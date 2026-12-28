#!/usr/bin/env bash
# Put a program on the ESP32 over USB, then show its messages.
#   bash load-esp32.sh desk    pretend readings to Home Assistant over Wi-Fi, no car needed
#   bash load-esp32.sh car     real readings through the Panlong, shown on this laptop only
#   bash load-esp32.sh live    real readings to Home Assistant over Wi-Fi
#   bash load-esp32.sh watch   only show the messages, without loading anything
# To enter different Wi-Fi details, add --wifi: bash load-esp32.sh live --wifi
# To enter a phone hotspot, for use away from home, add --hotspot.
#   "desk --hotspot" uses only the hotspot. "live --hotspot" uses home Wi-Fi first.
# Ctrl+C stops the messages. The board keeps running until you unplug it.
set -eu
cd -- "$(dirname -- "$0")"
program="${1:-}"
case "$program ${2:-}" in
    "desk " | "desk --wifi" | "car " | "live " | "live --wifi" | "desk --hotspot" | "live --hotspot" | "watch ") ;;
    *) echo "Usage: bash load-esp32.sh desk|car|live|watch   (add --wifi or --hotspot to desk or live)" >&2; exit 2 ;;
esac
if [[ -z "${CONTAINER_ID:-}" ]]; then
    exec distrobox enter pilot -- bash ./load-esp32.sh "$@"
fi

if ! compgen -G "/dev/ttyUSB*" > /dev/null; then
    echo "The ESP32 isn't plugged in, or the cable only charges. Plug it in and try again." >&2
    exit 1
fi

# The first run downloads the building tool, which is large. It stays in your home folder.
pio=.venv-esp32/bin/pio
if [[ ! -x "$pio" ]]; then
    echo "Setting up the ESP32 building tool. This happens only once."
    python3 -m venv .venv-esp32
    .venv-esp32/bin/python -m pip install -q "platformio==6.2.0"
fi

if [[ "$program" != watch ]]; then
    if [[ ! -f .env ]]; then
        echo "Configure the MQTT login in .env first. See README.md." >&2
        exit 1
    fi
    set -a
    source ./.env
    set +a
    python3 esp32/make_secrets.py "$@"
    # This board's USB link sometimes drops out, so try up to three times.
    for try in 1 2 3; do
        if "$pio" run -d esp32 -e "$program" -t upload; then break; fi
        if [[ "$try" == 3 ]]; then
            echo "Loading failed three times. Unplug the board, plug it back in and try again." >&2
            exit 1
        fi
        echo "That didn't work. Trying again..."
        sleep 2
    done
    echo "Loaded."
fi
echo "Showing the board's messages. Press Ctrl+C to stop watching."
exec "$pio" device monitor -d esp32
