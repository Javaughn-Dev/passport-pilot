# Passport Pilot

DIY Android companion app for my 2023 Honda Passport — live vehicle telemetry, 3D digital twin, and Home Assistant integration.

**Phase 1: read-only diagnostics.** The Python bridge reads fuel level, engine RPM and adapter voltage from the Passport over Bluetooth Classic. Simulated fuel updates have reached a local Mosquitto broker. The next step is verifying delivery in Home Assistant. The Android app and 3D twin are planned.

[Project overview](docs/00-overview.md) · [Architecture diagram](docs/images/architecture.png) · [Live test results](docs/01-obd-data.md) · [Current status](docs/current-status.md)

## Read the Passport once with the paired Panlong

On the configured laptop, park outdoors, set the parking brake, plug in the adapter and turn the ignition **ON** with the engine off. Close any phone app using the adapter.

Open a **Bazzite terminal in this project folder** and run:

```bash
bash read-fuel.sh
```

The shortcut enters `pilot`, connects over Bluetooth Classic channel 1, prints adapter voltage, engine RPM and fuel percentage, then disconnects. It also works from inside `pilot`. Switch the ignition off and unplug the adapter afterward.

`Engine RPM: 713 / 715` means two controllers reported slightly different speeds. Identical readings appear once. `unknown` means no valid RPM reading was received.

The verified address is stored privately in `local/obd-address` on this laptop. Two devices were named `OBDII`; don't select one by name alone. On a fresh checkout, set `OBD_BLUETOOTH_ADDRESS` inside `pilot` to the locally verified address before running the shortcut. See [first live reading and transport details](docs/01-obd-data.md).

## Open in OpenCode
Clone this repository or extract the ZIP to a new folder, keeping any existing project intact. Open a terminal (Bazzite host or Distrobox where OpenCode is installed):
```bash
cd ~/Projects/passport-pilot
opencode
```
Adjust the directory to your checkout. OpenCode reads project guidance from AGENTS.md. If using the desktop interface, select the passport-pilot folder.

Start with this prompt:
> Read AGENTS.md, docs/current-status.md and docs/original-roadmap.md. Inspect my project, summarize the verified progress and blockers, and help me continue Phase 1. Do not redo the failed Panlong tests. Start with offline simulation and ask before modifying the Bazzite host or connecting to the car.

Official instructions: https://opencode.ai/docs/instructions/

## Run the starter inside pilot
Open a Bazzite terminal in this project folder (the one containing `bridge/`). Enter the existing container:
```bash
distrobox enter pilot
```
Inside **pilot**, activate the Python environment already set up for the original Bluetooth scripts:
```bash
source ~/Projects/passport/.venv/bin/activate
```
For a fresh setup without that environment, create one in this project instead:
```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
```
Run the offline checks from the project folder. These only need Python:
```bash
python -m unittest discover -s tests -v
python bridge/fuel_bridge.py --once
```
Expected: `SIMULATED passport/sim/fuel: 62.0`. This is a fixed test value.

## Check simulated fuel in Home Assistant
The [local Mosquitto check](docs/01-obd-data.md) passed. To verify delivery to Home Assistant, use the broker its MQTT integration connects to.

1. In Home Assistant, open **Settings → Devices & services → MQTT → Configure**. Under **Listen to a topic**, enter `passport/sim/fuel` and select **Start listening**. Start here because these messages aren't retained.
2. In the project folder inside **pilot**, copy `.env.example` to `.env` if you don't already have one. Edit `.env` locally with the broker host, port, username and password. Quote shell-special values. Only source a file you trust.
3. With the Python environment active, load those settings and send one test reading:
```bash
set -a
source .env
set +a
python bridge/fuel_bridge.py --mqtt --once
```
Look for **`62.0` on `passport/sim/fuel` in Home Assistant**. The terminal prints a reading before delivery is confirmed. For updates every 30 seconds, run `python bridge/fuel_bridge.py --mqtt` and stop with Ctrl+C.

The [example sensors](home-assistant/mqtt-sensors.example.yaml) are optional for the listener check. Merge them into your existing configuration to display **Passport Simulated Fuel** separately from live fuel. The bridge defaults to port 1883 on a trusted LAN; keep the broker private and use TLS and authentication across untrusted networks.

## Other live connections and MQTT
For the Panlong bridge inside **pilot**, activate the existing Python environment and run the following from the project folder. This is the underlying one-shot command for the shortcut:
```bash
export OBD_BLUETOOTH_ADDRESS="$(cat local/obd-address)"
python bridge/fuel_bridge.py --live --bluetooth --once
```
Once Home Assistant receives simulated readings, load the broker settings as above and add `--mqtt` to the live command for a supervised one-shot test on `passport/fuel`. Remove `--once` for 30-second updates. Stop with Ctrl+C, switch the ignition off and unplug the adapter.

### Alternative serial device
Only test parked outdoors with ignition on. Use your actual device name (examples /dev/ttyUSB0 or /dev/rfcomm0); check permissions before proceeding. Don't assume Bluetooth pairing makes a serial device available.
```bash
python bridge/fuel_bridge.py --live --port /dev/ttyUSB0 --once
```
After the fuel reading is verified:
```bash
python bridge/fuel_bridge.py --live --port /dev/ttyUSB0 --mqtt
```
The live path uses standard read-only fuel PID requests and defaults to 30-second updates. Unsupported data is unknown. Stop with Ctrl+C and remove development hardware after testing.

Optional Bluetooth diagnostics: for BLE, export DBUS_SYSTEM_BUS_ADDRESS=unix:path=/run/host/run/dbus/system_bus_socket inside pilot then run python bridge/ble_scan.py. For the Zurich, run python bridge/test_rfcomm.py YOUR_VERIFIED_MAC --channel 1. This is an adapter command test, not a vehicle control script.

## Repository contents
- AGENTS.md — project rules and instructions for OpenCode
- docs/original-roadmap.md — original user plan, unchanged
- docs/current-status.md — detailed testing history and resume point
- docs/01-obd-data.md — verified live readings, fuel format and local MQTT test
- read-fuel.sh — one-shot Panlong reading from Bazzite or pilot
- bridge/ — fuel bridge, Bluetooth Classic support and optional adapter diagnostics
- tests/ — offline fuel and Bluetooth response tests
- home-assistant/ — optional example MQTT sensor configuration

Keep adapter addresses and private diagnostics in `local/` and broker credentials in `.env`. Both are excluded from Git.
