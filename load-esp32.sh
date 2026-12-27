#!/usr/bin/env bash
# Build the ESP32 program, load it onto the board over USB, then show its messages.
# To enter different Wi-Fi details: bash load-esp32.sh --wifi
# Ctrl+C stops the messages. The board keeps sending until you unplug it.
set -eu
cd -- "$(dirname -- "$0")"
if [[ -z "${CONTAINER_ID:-}" ]]; then
    exec distrobox enter pilot -- bash ./load-esp32.sh "$@"
fi
if [[ ! -f .env ]]; then
    echo "Configure the MQTT login in .env first. See README.md." >&2
    exit 1
fi
set -a
source ./.env
set +a
python3 esp32/make_secrets.py "$@"

# The first run downloads the building tool, which is large. It stays in your home folder.
pio=.venv-esp32/bin/pio
if [[ ! -x "$pio" ]]; then
    echo "Setting up the ESP32 building tool. This happens only once."
    python3 -m venv .venv-esp32
    .venv-esp32/bin/python -m pip install -q "platformio==6.2.0"
fi
"$pio" run -d esp32 -t upload
echo "Loaded. Showing the board's messages. Press Ctrl+C to stop watching."
exec "$pio" device monitor -d esp32
