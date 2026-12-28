"""Prepare the private settings file that the ESP32 program needs.

load-esp32.sh runs this for you. It asks for your Wi-Fi name and password the first time, saves
them in .env next to your MQTT login, and copies all of them into esp32/src/secrets.h.
It also adds the Panlong's Bluetooth address, which was saved when the laptop first read the car.
Git ignores these files, so they stay on this laptop.

To enter different Wi-Fi details: bash load-esp32.sh live --wifi
To enter a phone hotspot, for use away from home: bash load-esp32.sh live --hotspot
The hotspot also needs the WG_ (WireGuard) settings in .env.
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


def ask_wifi(kind="WIFI", title="home Wi-Fi"):
    """Ask for the details of a network and add them to .env."""
    print(f"The ESP32 needs your {title}. It must be 2.4 GHz.")
    saved = os.getenv(f"{kind}_NAME"), os.getenv(f"{kind}_PASSWORD")
    if all(saved):
        print("Press Enter without typing a name to keep the saved one.")
    name = input("Its name: ").strip()
    if not name and all(saved):
        return saved
    password = getpass("Its password (nothing appears while you type): ")
    if not name or not 8 <= len(password) <= 63:
        raise SystemExit("A Wi-Fi name and a password of 8 to 63 characters are needed. Nothing was saved.")
    env = PROJECT / ".env"
    kept = [line for line in env.read_text(encoding="utf-8").splitlines()
            if not line.startswith((f"{kind}_NAME=", f"{kind}_PASSWORD="))]
    # shlex.quote protects special characters, such as $ or spaces.
    kept += [f"{kind}_NAME={shlex.quote(name)}", f"{kind}_PASSWORD={shlex.quote(password)}"]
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


def away_settings(text):
    """Settings for the hotspot and the encrypted tunnel. Empty if there is no hotspot."""
    name, password = os.getenv("HOTSPOT_NAME"), os.getenv("HOTSPOT_PASSWORD")
    if "--hotspot" in sys.argv[1:]:
        name, password = ask_wifi("HOTSPOT", "phone hotspot")
    if not name or not password:
        return ""
    keys = ["WG_PRIVATE_KEY", "WG_ADDRESS", "WG_SERVER_KEY", "WG_ENDPOINT", "WG_PORT"]
    missing = [key for key in keys if not os.getenv(key)]
    if missing:
        raise SystemExit("The hotspot needs these WireGuard settings in .env: " + ", ".join(missing))
    lines = [f"#define HOTSPOT_NAME {text(name)}", f"#define HOTSPOT_PASSWORD {text(password)}"]
    lines += [f"#define {key} {text(os.environ[key])}" for key in keys[:-1]]
    lines.append(f"#define WG_PORT {int(os.environ['WG_PORT'])}")
    if sys.argv[1:] == ["desk", "--hotspot"]:
        lines.append("#define HOTSPOT_ONLY  // This test ignores the home Wi-Fi.")
    return "\n".join(lines) + "\n"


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
{away_settings(text)}""")


if __name__ == "__main__":
    main()
