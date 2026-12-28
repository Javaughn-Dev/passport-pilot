"""Prepare the private settings file that the ESP32 program needs.

load-esp32.sh runs this for you. It asks for your Wi-Fi name and password the first time, saves
them in .env next to your MQTT login, and copies all of them into esp32/src/secrets.h.
It also adds the Panlong's Bluetooth address, which was saved when the laptop first read the car.
Git ignores these files, so they stay on this laptop.

To enter different Wi-Fi details: bash load-esp32.sh desk --wifi
"""
from getpass import getpass
import json
import os
from pathlib import Path
import re
import shlex
import sys

PROJECT = Path(__file__).resolve().parents[1]


def private_write(path, text):
    """Save a file that only your own account can read."""
    # Write a new file, then swap it in, so an interruption can't leave .env half written.
    temporary = path.with_name(path.name + ".new")  # Git ignores this name too.
    temporary.unlink(missing_ok=True)
    with open(os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w",
              encoding="utf-8") as file:
        file.write(text)
    temporary.replace(path)


def ask_wifi():
    """Ask for the Wi-Fi details and add them to .env."""
    print("The ESP32 needs your home Wi-Fi. It must be a 2.4 GHz network.")
    name = input("Wi-Fi name: ").strip()
    password = getpass("Wi-Fi password (nothing appears while you type): ")
    if not name or not 8 <= len(password) <= 63:
        raise SystemExit("A Wi-Fi name and a password of 8 to 63 characters are needed. Nothing was saved.")
    env = PROJECT / ".env"
    kept = [line for line in env.read_text(encoding="utf-8").splitlines()
            if not line.startswith(("WIFI_NAME=", "WIFI_PASSWORD="))]
    # shlex.quote protects special characters, such as $ or spaces.
    kept += [f"WIFI_NAME={shlex.quote(name)}", f"WIFI_PASSWORD={shlex.quote(password)}"]
    private_write(env, "\n".join(kept) + "\n")
    return name, password


def panlong_address(needed):
    """Find the adapter's address, in the same places live-fuel.sh looks."""
    saved = PROJECT / "local/obd-address"
    address = os.getenv("OBD_BLUETOOTH_ADDRESS") or (
        saved.read_text(encoding="utf-8").strip() if saved.exists() else "")
    if re.fullmatch(r"(?:[0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}", address):
        return address
    if needed:
        raise SystemExit("The Panlong's address wasn't found in local/obd-address.")
    return ""


def main():
    # load-esp32.sh has already read .env, so its settings are available here.
    name, password = os.getenv("WIFI_NAME"), os.getenv("WIFI_PASSWORD")
    if not name or not password or "--wifi" in sys.argv[1:]:
        name, password = ask_wifi()

    address = panlong_address(needed=sys.argv[1:2] in (["car"], ["live"]))

    # json.dumps adds the quotes and protects special characters in a way C++ also understands.
    def text(value):
        return json.dumps(value, ensure_ascii=False)

    private_write(PROJECT / "esp32/src/secrets.h", f"""\
// PRIVATE: made by make_secrets.py. Never share this file or add it to Git.
#pragma once
#define WIFI_NAME {text(name)}
#define WIFI_PASSWORD {text(password)}
#define MQTT_HOST {text(os.environ["MQTT_HOST"])}
#define MQTT_PORT {int(os.getenv("MQTT_PORT", "1883"))}
#define MQTT_USERNAME {text(os.getenv("MQTT_USERNAME", ""))}
#define MQTT_PASSWORD {text(os.getenv("MQTT_PASSWORD", ""))}
#define PANLONG_ADDRESS {text(address)}
""")


if __name__ == "__main__":
    main()
