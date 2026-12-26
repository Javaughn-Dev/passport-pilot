# Phase 1 status — 2026-12-25

## Current checkpoint: 3D Passport fuel card running in Home Assistant
- The [dark showroom card](../README.md#3d-passport-fuel-card) combines a rotatable, stylized Platinum White Pearl 2023 EX-L with the `sensor.passport_simulated_fuel` gauge. [Screenshot](images/passport-fuel-card.png) · [Offline preview](../home-assistant/passport-card/preview.html) · [Card YAML](../home-assistant/passport-card/card.example.yaml).
- Verified in a local Chromium preview with example states: dragging, keyboard rotation, reset, the sensor details event, 0%, 62%, 100%, the 15% amber threshold and unavailable handling. Checked widths from 270 to 720 pixels. The preview loaded only the HTML and the card script.
- These checks were repeated after the final model revision (side-profile opening view, see-through glass, roof rails and new wheels). Eight angles around the vehicle rendered cleanly with WebGL and with the Canvas fallback, with no console errors. The screenshot shows this version.
- **Installed in Home Assistant on 2026-12-26.** The file served at `/local/passport-card.js` matched the project copy by SHA-256. With the simulator running, the owner's dashboard showed the card at **62%**, labelled **Simulated**, with the model rotated from its opening view. After simulated updates stopped, the owner confirmed the card changed to **Unavailable**. The exact transition time was not measured.
- The model is illustrative; only the gauge uses sensor data. No live vehicle data has been shown on the card. The dashboard result below is for the built-in gauge.

## Home Assistant dashboard displayed 62% simulated fuel
- MQTT discovery registered **Passport Simulated Fuel**. A fresh subscriber verified that Mosquitto retained the configuration at `homeassistant/sensor/passport_pilot_sim_fuel/config`. The owner confirmed the entity displayed **62%** in Home Assistant.
- An independent subscriber received five non-retained, QoS 1 simulated readings over 120.02 seconds. The timed test stopped after the fifth reading.
- After updates stopped, the owner verified `sensor.passport_simulated_fuel` was `unavailable` in **Developer tools → States**. The configured expiry is 90 seconds; the exact transition time was not measured.
- The dashboard initially showed **Entity is currently unavailable** after the simulation stopped. The owner confirmed the gauge displayed **62%** when simulated updates resumed. [Restart the simulator](../README.md#simulated-fuel-sensor-and-gauge) with `bash simulate-fuel.sh` from the project folder. Discovery only needs to run once.
- A later run stopped early on an unconfirmed MQTT delivery. The cause is unknown. The repeating simulator now retries with a fresh connection on the next interval and stops after three consecutive failures.
- **Shortcut verified in `pilot`:** an independent subscriber received three non-retained QoS 1 readings from `bash simulate-fuel.sh` at 0.00, 30.01 and 60.01 seconds. The shortcut exited cleanly on interrupt. All nine offline tests passed, including recovery after a missed acknowledgement and stopping after repeated failures.

## Python bridge → Mosquitto → Home Assistant verified in simulation
- The owner published `62.0` in Home Assistant's **MQTT settings**. The listener received it on `passport/sim/fuel` with QoS 0 and retain off. Retyping both topic fields resolved a control-character error.
- From `pilot`, `python bridge/fuel_bridge.py --mqtt --once` sent a second simulated `62.0` to `passport/sim/fuel`. Mosquitto acknowledged the QoS 1 publication. The owner confirmed a second reading appeared in Home Assistant without another manual publish.
- Broker settings are saved in the laptop's ignored `.env` with owner-only permissions. [Repeat the bridge check](../README.md#check-simulated-fuel-in-home-assistant) with the listener running.

## Live fuel verified on the Passport
- The saved Panlong address matched a paired, bonded and trusted `OBDII` with both BLE and Serial Port services. A second `OBDII` had only the Serial Port service. A fresh service lookup returned `JL_SPP`, RFCOMM **channel 1**.
- A direct socket from `pilot` connected without `/dev/rfcomm0`. The adapter identified itself as `ELM327 v1.5`. One of the two responding controllers advertised standard fuel PID `012F`. The car returned **28.6%**, consistent with the owner's dashboard observation of just above one quarter. Both RPM responses decoded to **0 RPM**. Adapter voltage was **11.7 V** with ignition on and engine off.
- The one-shot Bluetooth bridge matched the recorded replies in an offline replay inside `pilot`. The private logs and verified address are under ignored `local/`.
- **Idle RPM fix:** the owner reported `unknown` with the engine running. A short read-only idle check returned two valid RPM replies each time; three of four pairs differed by 1–4 RPM. The bridge now displays distinct readings side by side. All four samples passed an offline CLI replay in `pilot`, along with zero and missing-data cases. Seven unit tests and compilation passed. The owner confirmed the updated script is working.
- **Repeat:** from a Bazzite terminal in this folder, `bash read-fuel.sh` enters `pilot` and takes one live reading. See [setup and shutdown](../README.md#read-the-passport-once-with-the-paired-panlong).
- No actual vehicle data has been published to MQTT or confirmed in Home Assistant.

## 2026-12-22: simulated MQTT delivery verified locally
- Inspected `~/Projects/passport`: it contains the original `ble_scan.py`, `ble_connect.py` and `.venv`. The bridge runs from this separate project folder.
- Both offline validation tests and `python -m compileall -q bridge tests` passed. `python bridge/fuel_bridge.py --once` printed `SIMULATED passport/sim/fuel: 62.0`.
- A separate subscriber received the one-shot message and two repeating messages **30.001 seconds apart** through a temporary, loopback-only Mosquitto 2.0.21 broker. All three were `62.0` on `passport/sim/fuel`, QoS 1, non-retained. No publication to `passport/fuel` was observed. The broker was stopped after the test.
- The desktop sandbox's Python 3.14 loaded Paho MQTT 2.2.0 from the existing `pilot` virtual environment. The raw log is in the ignored `local/` folder. See [Phase 1 readings and test instructions](01-obd-data.md).

## Earlier hardware and environment checks
- Bazzite Bluetooth service and controller were operational.
- Inside Fedora 45 Distrobox (pilot), Python venv and bleak, obd, paho-mqtt were installed.
- The default D-Bus socket was missing inside the container. Pointing DBUS_SYSTEM_BUS_ADDRESS to unix:path=/run/host/run/dbus/system_bus_socket made BLE discovery work.
- bluez-deprecated tools (rfcomm, sdptool, hcitool, hciconfig) were installed inside pilot; host RFCOMM kernel module was loaded.
- Panlong Bluetooth 4.0 SE: phone Bluetooth connection worked but ECU connection failed. BLE connected intermittently, AE01 writable/AE02 notify and FFF2 writable/FFF1 notify verified; ATI/ATZ produced no observed responses. Classic scan/SDP/RFCOMM attempts failed (Host is down). No confirmed ELM327 exchange at that point.
- Zurich identifier as reported by owner: 2AMWORF-BT825. Classic discovery, pairing, bonding, trusting, SPP service UUID 1101 and RFCOMM channel 1 confirmed. Creating /dev/rfcomm0 inside pilot returned Permission denied. This does not prove serial command incompatibility. A direct Python RFCOMM socket test was proposed but no result was reported.
- At handoff neither adapter had returned verified ECU data. The December 25 Classic serial session resolved this for the Panlong. The earlier BLE path remains unverified.
- No confirmed host package layering or reboot. The starter export did not include an Android project or Git history.

## Hardware decision before the successful Panlong test
Owner prefers wireless, reputable non-clone, cheap if possible. Latest recommendation was green OBDLink LX Bluetooth, model 427201, Amazon ASIN B00H9S71LW (https://www.amazon.com/dp/B00H9S71LW). Its documented Classic SPP/ELM-compatible interface is promising; exact Bazzite/Distrobox/Honda/Python-OBD combination and PID support are untested. No purchase confirmed. No reliable non-clone under $20 was established. Wired OBDLink SX USB or vLinker FS USB are alternatives if Bluetooth is not required. Generic cheap FORScan USB adapters were considered but not proven non-clones.

## Next steps
1. At the next owner-approved, parked outdoor test, check the live fuel reading against the dash, then verify one real reading on `passport/fuel` through Home Assistant's listener.
2. Configure a separate live fuel sensor and confirm real updates at the 30-second interval in Home Assistant before marking Phase 1 complete.

## Roadmap notes
Original roadmap is preserved in original-roadmap.md. Generic OBD-II is not a guarantee of door, lock, window or tire data. Phase 2 can display unknown values until validated. A permanent ESP32 needs automotive-rated regulated power, standby current management and secure network access. Remote connectivity away from Wi-Fi requires an intentional network design; do not expose unauthenticated MQTT or Home Assistant to the internet.
