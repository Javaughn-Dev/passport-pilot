# Passport Pilot

DIY Android companion app for my 2023 Honda Passport — live vehicle telemetry, 3D digital twin, and Home Assistant integration.

**Phase 1: read-only diagnostics.** The Python bridge reads fuel level, engine RPM and adapter voltage from the Passport over Bluetooth Classic. The Home Assistant dashboard displayed **62%** on its built-in simulated gauge. A [3D Passport fuel card](#3d-passport-fuel-card) is installed in Home Assistant and displays live fuel readings from the Passport, verified arriving every 30 seconds. The [Android app](android) shows the fuel level from Home Assistant with a rotating 3D Passport, and runs on the owner's phone. It has shown live fuel and engine data from the Passport.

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
Expected: `SIMULATED passport/sim/fuel: 62.0` and `SIMULATED passport/sim/engine: ON`. These are fixed test values.

## Check simulated fuel in Home Assistant
The [one-shot simulation](docs/01-obd-data.md#home-assistant-listener-check--2026-12-25) reached Home Assistant through Mosquitto. To repeat it, use the broker that Home Assistant's MQTT integration connects to.

1. In Home Assistant, open **Settings → Devices & services → MQTT → MQTT settings**. Under **Listen to a topic**, enter `passport/sim/fuel` and select **Start listening**. Start here because these messages aren't retained.
2. In the project folder inside **pilot**, copy `.env.example` to `.env` if you don't already have one. Set `chmod 600 .env` and edit it locally with the broker host, port and dedicated MQTT login. Quote shell-special values. Only source a file you trust.
3. With the Python environment active, load those settings and send one test reading:
```bash
set -a
source .env
set +a
python bridge/fuel_bridge.py --mqtt --once
```
Look for **`62.0` on `passport/sim/fuel` in Home Assistant**. The terminal prints a reading before delivery is confirmed. For updates every 30 seconds, run `python bridge/fuel_bridge.py --mqtt` and stop with Ctrl+C.

The bridge defaults to port 1883 on a trusted LAN; keep the broker private and use TLS and authentication across untrusted networks.

## Simulated fuel sensor and gauge

**Already registered?** In a **Bazzite terminal** in this project folder, run:

```bash
bash simulate-fuel.sh
```

The shortcut enters `pilot`, loads the trusted `.env` and sends a simulated `62.0` and a running engine every 30 seconds. Add `--sim-engine off` to simulate a stopped engine. Leave the terminal open while using the gauge. Stop with Ctrl+C. After 90 seconds without a reading, the card can show **Entity is currently unavailable**. Restart the shortcut to restore the gauge; there's no need to recreate the card.

If the broker doesn't acknowledge an update, the repeating simulator opens a fresh connection at the next interval. It stops after three consecutive failures. Check that the broker is running and the laptop is on the trusted network before restarting.

**First-time registration:** with MQTT discovery enabled and the default `homeassistant` prefix, run `python bridge/fuel_bridge.py --mqtt --discover-sim` once before starting the simulator. This publishes the [retained sensor configuration](home-assistant/simulated-fuel.discovery.json) and exits. The readings themselves are never retained. The [manual YAML example](home-assistant/mqtt-sensors.example.yaml) is an alternative; use only one registration method per sensor.

To display the gauge:

1. Go to **Settings → Devices & services → Entities** and find **Passport Simulated Fuel**. Check its entity ID; the default is `sensor.passport_simulated_fuel`.
2. Open an editable dashboard, select **Edit → Add card → Gauge**, and choose that entity.
3. Set the minimum to `0`, maximum to `100`, and keep **Simulated** in the name. Save the card. Alternatively, paste the [gauge card YAML](home-assistant/simulated-fuel-gauge.example.yaml) into a Manual card, adjusting the entity ID if needed.

## 3D Passport fuel card

The [custom card](home-assistant/passport-card/passport-card.js) shows a rotating 3D 2023 Honda Passport EX-L in Platinum White Pearl. It reads the same Home Assistant sensor as the built-in gauge. It is made of three files that must stay together: `passport-card.js` (the card), `passport.glb` (the 3D model) and `passport-three.js` (the [three.js](https://threejs.org) drawing library, [MIT license](home-assistant/passport-card/passport-three.LICENSE.txt)).

![Local preview of the dark showroom card with a pearl-white Passport and 62% simulated fuel](docs/images/passport-fuel-card.png)

**Try it on the laptop:** run this in the project folder, then open <http://127.0.0.1:8090/preview.html> in Brave. Press Ctrl+C in the terminal when finished.

```bash
python3 -m http.server 8090 --bind 127.0.0.1 --directory home-assistant/passport-card
```

Drag the SUV sideways or use the arrows. Select **360°** to reset. Expand **Preview controls** to move the fuel slider or try **Unavailable**. These controls use local examples without contacting Home Assistant, MQTT or the vehicle.

**Add it to Home Assistant** alongside the existing gauge:

1. Copy `passport-card.js`, `passport-three.js` and `passport.glb` from `home-assistant/passport-card/` into `www` in the **Home Assistant configuration directory** (usually `/config/www/`). If you just created `www`, restart Home Assistant once. Files there are publicly served by Home Assistant.
2. In Home Assistant, open **Settings → Dashboards → ⋮ → Resources → Add resource**. If **Resources** is missing, enable **Advanced mode** in your profile.
3. Enter `/local/passport-card.js?v=2` as the URL and choose **JavaScript module**. Save and refresh the dashboard. If an older version is already listed, edit it instead of adding a second one.
4. Choose **Edit dashboard → Add card → Manual**, paste the [card YAML](home-assistant/passport-card/card.example.yaml) below and save. If the simulated entity was renamed, use its actual ID.

```yaml
type: custom:passport-fuel-card
entity: sensor.passport_simulated_fuel
```

5. From a **Bazzite terminal in the project folder**, run `bash simulate-fuel.sh`. Check that both cards show **62%** and the new card says **Simulated**. Tap **Fuel level** for Home Assistant's sensor details. Press Ctrl+C to stop; after the sensor's 90-second expiry, check for **Unavailable**.

The gauge changes to amber at or below 15%. A valid zero displays **0%**. Missing, disconnected, unknown or invalid readings display **Unavailable**. Home Assistant handles expiry, so a stable fuel level can stay on screen while the bridge keeps reporting it. The card defaults to the **Simulated** label. Only after a separate vehicle sensor has been verified should a card use that entity with `simulated: false` (label: **Sensor**).

If Home Assistant says **Custom element doesn't exist**, check that `/local/passport-card.js?v=2` loads on your Home Assistant server, that `passport-three.js` is beside it, and that the resource type is **JavaScript module**. If the card says **3D view unavailable**, check `passport.glb`; the browser also needs WebGL 2. When replacing the card file, increase the number after `v=` in the existing resource and refresh.

## Live fuel in Home Assistant

**The owner confirmed live fuel in Home Assistant on 2026-12-26.** A separate subscriber received five consecutive live readings about 30 seconds apart. Real readings use a separate sensor, **Passport Fuel** (`sensor.passport_fuel`), on `passport/fuel`. It stays unavailable until the car sends a reading.

**Before going to the car,** run this in a **Bazzite terminal in the project folder**. It registers the live fuel and engine sensors and checks the broker without contacting the vehicle or sending a reading:

```bash
bash live-fuel.sh --check
```

Add a second Manual card using the [live card YAML](home-assistant/passport-card/live-card.example.yaml). It is labelled **Sensor**; keep the **Simulated** card separate.

**At the car:** park outdoors, set the parking brake, plug in the Panlong and turn the ignition **ON** with the engine off. Close any phone app using the adapter. Keep the laptop within Bluetooth range and on the network that reaches Home Assistant.

```bash
bash live-fuel.sh
```

1. The script checks the broker, connects and shows one reading. Compare it with the dash.
2. Type `y` only if it matches. Any other answer stops without sending anything.
3. It takes fresh fuel and engine readings and sends them every 30 seconds. Press Ctrl+C to stop.
4. Check that the live card changes to **Unavailable** after 90 seconds. Switch the ignition off and unplug the adapter.

The Panlong drops an idle Bluetooth link, so the bridge connects afresh for each reading. If a read fails, the bridge sends nothing, reconnects at the next interval and takes a new reading. It stops after five consecutive failures and never repeats the last value. After an unconfirmed MQTT delivery it takes a new reading at the next interval, and stops after three consecutive failures.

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
- esp32/ — programs for the ESP32 that will replace the laptop: a desk test (simulated), a car test (real readings, shown on the laptop only) and the live program (real readings, sent to Home Assistant)
- load-esp32.sh — `desk`, `car` or `live` loads that program onto the board over USB; `watch` shows its messages; add `--hotspot` for use away from home
- docs/in-car-hardware.md — ESP32 and Raspberry Pi compared, to replace the laptop
- docs/03-app-architecture.md — how the app, Home Assistant and the car fit together
- docs/01-obd-data.md — verified live readings, fuel format and local MQTT test
- read-fuel.sh — one-shot Panlong reading from Bazzite or pilot
- live-fuel.sh — send dash-confirmed live readings to Home Assistant; `--check` tests the broker only
- listen-doors.sh — at the car: listen for door and lock messages through the Panlong (shown and logged on the laptop only)
- simulate-doors.sh — pretend doors and lock, to try the app and [notifications](home-assistant/lock-notifications.example.yaml) without a vehicle
- simulate-fuel.sh — keep the simulated dashboard gauge updated without a vehicle
- android/ — Passport Pilot Android app (Kotlin, Compose), with a [guide for non-coders](android/README.md)
- bridge/ — fuel bridge, Bluetooth Classic support and optional adapter diagnostics
- tests/ — offline fuel and Bluetooth response tests
- home-assistant/ — live and simulated sensor discovery payloads, gauge, 3D fuel card and manual MQTT examples

Keep adapter addresses and private diagnostics in `local/` and broker credentials in `.env`. Both are excluded from Git.
