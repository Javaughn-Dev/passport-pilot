# Project status

## In progress: doors, tailgate and lock (2026-12-28)
- **No real door or lock data has been received yet.** Everything below was checked with simulated data only.
- The app now has **Doors** and **Lock** lines, and the 3D doors and tailgate swing open. The car turns to show each door as it opens. Unknown is shown as **Unavailable**, never as closed or locked. An unknown door is still drawn closed, so the words are what count.
- Checked on an Android 17 emulator with a pretend Home Assistant: all closed, one open, all open, unavailable, and live sensors missing. All 16 app tests passed.
- `bash simulate-doors.sh` creates six simulated sensors and sends pretend doors and lock on `passport/sim/body`. A separate listener on the real broker received every change. The live sensors are not created yet.
- [Lock notifications](../home-assistant/lock-notifications.example.yaml) are a Home Assistant automation for the owner to paste in. **Not tested yet.**
- `bash listen-doors.sh` is ready for the car. It asks one standard question (`0100`), then only listens through the Panlong. It tests whether door messages can be heard at the diagnostic port, or whether the car's gateway hides them. It sends nothing to Home Assistant and saves its log in `local/`.
- Message positions come from the open-source [opendbc](https://github.com/commaai/opendbc) files for the 2019-25 Passport: doors and tailgate in message 405, and a possible lock code in 309. The lock one is only a candidate, so the program also searches for it.

## Current checkpoint: encrypted tunnel for use away from home (2026-12-28)
- Away from home, the ESP32 can now join a phone hotspot and send through WireGuard to the owner's OPNsense router. This is the path a SIM card would use. At home it still uses the home Wi-Fi directly. It never sends the MQTT login over the hotspot without the tunnel.
- **Verified with simulated readings:** the broker received them from the ESP32 through the phone's hotspot and the tunnel. They still arrived after the owner added firewall rules that let the ESP32 reach only the MQTT broker. That everything else is blocked has not been tested.
- The WireGuard library's own class crashed the board while closing the tunnel. `esp32/src/tunnel.h` replaces that part and ends connections first. When the tunnel was cut off mid-connection on purpose, the old order crashed 6 times out of 6 and the new one sent 39 readings without a crash. Another 67 normal readings through the tunnel all succeeded. Free memory stayed level. These repeat tests used home Wi-Fi with the tunnel, not mobile data.
- **Tested in the car without the laptop (2026-12-28, 01:06 to 01:23):** powered in the car, with a phone hotspot for the internet. A separate recorder on the broker received 25 fuel readings (20.4% to 21.6%) and 24 engine readings, all ON. The owner said it worked great.
- Readings arrived every 43 seconds on average instead of 30. The longest gap was 58 seconds, so the 90-second limit was never reached. Many gaps were about 45 seconds, which fits one failed Bluetooth try and a retry, but the board's own messages weren't recorded, so this is a guess. One engine reading was also lost.
- **Not yet verified:** a run of several hours, and recovery after the car has been off overnight.

## The ESP32 sends real readings to Home Assistant (2026-12-27, about 22:35)
- **Verified at the car:** `passport.cpp` read the Passport through the Panlong and the broker confirmed fuel 23.5% and engine OFF. After the engine started, a separate listener on the broker received fuel 23.1% and engine ON twice, 30 seconds apart. The laptop only powered the board.
- Reading 20 showed 3 sent and 17 failed. At least the first 5 failures were indoors, away from the car. At least one (reading 19) was a Bluetooth connection failure at the car, cause unknown.
- The owner confirmed that the app showed the correct data and that the engine start worked.
- By reading 27: 8 sent, 19 failed. Of readings 21 to 27, 5 were sent and 2 failed, around the time the engine was started. Readings with the engine running took about 9 seconds each. Free memory stayed at 105 KB.
- **Not yet verified:** reliability over a longer run, running without the laptop, and recovery after the car has been off overnight.

## The ESP32 reads the real car (2026-12-27)
- At the car, the ESP32 read the Passport through the real Panlong with `car_test.cpp`. The laptop only powered it and showed its messages. It connected both with and without pairing.
- Engine off: fuel 24.7%, adapter 11.7V. Engine running (readings 18 to 21): fuel 24.7%, engine Running at 776 to 815 RPM, adapter 14.2 to 14.3V. Each reading took under 4 seconds.
- Readings 16 and 17 failed as the owner started the engine: first no connection, then an unexpected adapter identity, which the program rejected. It recovered by itself on reading 18. A voltage dip restarting the Panlong is the likely cause, but this is not proven.
- Total at the last screenshot: 12 good, 9 failed. The cause of the first 7 failures is not known yet.
- The owner confirmed that 24.7% matched the dash. The ignition was already on during the first 7 failures, so those are unexplained.
- `passport.cpp` (`bash load-esp32.sh live`) combines this with Wi-Fi and MQTT. It shares `panlong.h` and `home_assistant.h` with the two test programs. Bluetooth reads first with Wi-Fi off, then Wi-Fi comes on to send.
- **Home rehearsal (simulated):** the laptop stood in for the Panlong and the board sent to `passport/rehearsal/...` topics. Of 18 readings, 10 were sent and confirmed by the broker, 3 were deliberate faults that correctly sent nothing, and 5 were Bluetooth connection failures. Missing fuel and disagreeing engine speeds arrived as `unknown`.
- The laptop was showing pairing pop-ups during the rehearsal, which probably caused those 5 failures. This is not proven, and neither is whether taking turns with Wi-Fi improves reliability.
- The home Wi-Fi was too weak at the car, so the owner added a router closer to it.
- `panlong.h` asks for the adapter's identity a second time if the first answer is garbled.

## New 3D Passport model (2026-12-27)
- The owner supplied a more detailed model from their separate `3DModel-Passport` project. It replaces the old hand-coded shape in both the app and the Home Assistant card. The owner asked for the app's look to stay the same, so only the car changes.
- `passport.glb` is the model and `passport-three.js` the three.js r188 library that draws it. The model has separate doors, hood, liftgate, windows and lights, but they stay closed and off because the car does not report them.
- Checked on an Android 17 emulator with a pretend Home Assistant: turning by drag and buttons, reset, running with exhaust at the new tailpipes, off, unknown, and returning to the app. No crashes. The card was checked in Brave with 62% and Unavailable, and after being removed and re-added 20 times. All app tests passed.
- Installed on the owner's phone and in Home Assistant, where all three served files match the project by SHA-256. The owner said all was good. **Not yet verified:** battery use.
- The card now needs WebGL 2. The old slower drawing method for devices without it is gone; they show "3D view unavailable" and the fuel gauge keeps working.

## ESP32 car test program is ready for the car (2026-12-26)
- [`esp32/src/car_test.cpp`](../esp32/src/car_test.cpp) reads fuel and engine speed through the Panlong every 30 seconds and shows them over USB. It has no Wi-Fi or MQTT code, so it can't send readings anywhere. It can only ask the same six read-only questions as the Python bridge.
- It builds. The code that decodes the car's answers matches the Python bridge on 16 sample replies, including missing, cut-off and conflicting ones. All 25 tests passed. That check is skipped where no `g++` compiler is installed, which includes `pilot`.
- **Bluetooth rehearsal passed.** The laptop stood in for the Panlong and played back the replies recorded on 2026-12-25, plus made-up variations. The ESP32 connected eight times out of eight. It showed 28.6% and Off, then Running with two engine speeds. No fuel data, ignition off, a dropped link and a silent adapter all counted as failed readings, and it recovered afterwards. Only the six allowed questions were received.
- The laptop had to be visible and accept pairing for this. It required pairing both ways, so connecting without pairing is untested. The laptop's settings were restored and the pairing removed.
- `load-esp32.sh` now retries, because one load failed partway. The version with the real Panlong address is on the board.
- **Not yet verified:** the real Panlong and car. The Panlong may pair differently from the laptop.

## ESP32 desk test works (2026-12-26)
- The owner's board is an original **ESP32-D0WD-V3** (revision 3.1) with 4 MB of storage, read over USB. It has the Bluetooth Classic hardware the Panlong needs. Talking to the Panlong is untested.
- `bash load-esp32.sh desk` builds and loads [`esp32/src/desk_test.cpp`](../esp32/src/desk_test.cpp). This version only sends simulated readings: fuel 55% and a pretend engine that the BOOT button switches. It never contacts the car.
- Loading succeeded three times out of three at 115200 baud. The program started and reported a failed connection correctly when given made-up Wi-Fi details.
- The USB link was unreliable at times: two chip checks and one connection attempt failed, and one message log was scrambled. Later starts were clean.
- With the real Wi-Fi details, the owner confirmed that the simulated data came through and that the button worked.
- After the owner pressed Ctrl+C, readings continued. This is expected: Ctrl+C only stops the laptop showing messages. With no simulator running on the laptop, a separate subscriber received two fresh sets of 55.0 and ON, 30 seconds apart.
- **Not yet verified:** readings becoming Unavailable after the board is unplugged, and long runs.
- The owner plans a USA SIM card and wiring that switches off with the ignition. Location is not needed. The carrier is not chosen yet.

## The 3D car reacts to the engine (2026-12-26)
- First part of Phase 3 (the engine part of task 3.7, and a start on the honesty rule in 3.8). **Running** makes the car tremble with exhaust at both tailpipes, **Off** keeps it still, and an unknown status dims it under a "? Engine status unknown" badge. While checking, it is dimmed without the badge.
- The effects are illustrations of the engine reading, not measurements. They are in `android/app/src/main/assets/engine-effects.js`. The shared `passport-card.js` now only reports where the car was drawn, so the Home Assistant card looks the same and does not need uploading again.
- Checked on an Android 17 emulator with a pretend Home Assistant: running from four angles, off, unknown, recovery to running, and Android's remove-animations setting. No crashes. All app tests passed, including a new one for the honesty rule.
- Installed on the owner's phone, and the owner approved it for commit without giving detailed test results.
- **Not yet verified:** battery use, and the slower drawing method used when WebGL is unavailable.

## Phase 2 checkpoint reached: live car data in the owner's app (2026-12-26)
- The owner tested the redesigned app in the car and confirmed that both live fuel and engine data came through on their phone. This meets the roadmap's Phase 2 checkpoint.
- The report did not say whether both **Off** and **Running** were seen, or give the fuel value.
- Door lock status, also listed in task 2.4, is not available from the current diagnostic readings. It moves to the listen-only work in Phase 4.

## New app design with the 3D Passport (2026-12-26)
- The app's main page now follows the Home Assistant card: showroom background, rotating Passport, source label, segmented fuel gauge and engine line. Pulling down refreshes, replacing the button. This covers roadmap tasks 2.5 and 2.6 and brings a first 3D view forward from Phase 3.
- The app packs the same `passport-card.js` as the Home Assistant card. It runs in a WebView limited to one built-in page, with network and file access blocked. The model remains illustrative and does not show door, lock or light status.
- Checked on an Android 17 emulator with a pretend Home Assistant: dragging (including diagonally), rotate and reset buttons, pull to refresh, live, simulated, low, unavailable, returning to the app and 150% text. No crashes. All 9 app tests passed.
- Installed on the owner's phone, and the owner approved it for commit.

## Engine status works in simulation (2026-12-26)
- The bridge now reads engine speed with every fuel reading and publishes `ON`, `OFF` or `unknown` on `passport/engine` (simulated: `passport/sim/engine`). Every reply must agree. A missing or conflicting answer is `unknown`, never off.
- **Passport Engine** and **Passport Simulated Engine** are registered in Home Assistant through MQTT discovery. A fresh subscriber received both retained configurations. No engine readings had been sent at that point.
- The app shows an engine card: **Running**, **Off** or **Unavailable**. With the ignition off the car does not answer, so expect **Unavailable** then. **Off** means the ignition is on and the engine is not turning.
- All 24 bridge tests and 9 app tests passed. Running, off, expired, unknown, missing sensor and lost connection were checked on an Android 17 emulator with a pretend Home Assistant.
- The owner confirmed the simulation test passed on their phone with the real Home Assistant.
- Live engine data was later confirmed with the vehicle, as recorded above.

## The Android app reads from Home Assistant (2026-12-26)
- Task 2.1: the Android Studio **Empty Activity** (Compose) project in [`android/`](../android) built and ran on the owner's Galaxy S24 Ultra (Android 17). The owner saw the Hello screen, and `adb` confirmed `com.passportpilot.app` is installed.
- Task 2.3 is built: the app reads `sensor.passport_fuel` from Home Assistant every 10 seconds while open, with a separate, clearly labelled simulated source. Missing, invalid or failed readings show **Unavailable**. It has no control features. See the [plain-English guide](../android/README.md).
- The access token is entered on the phone and stored encrypted with an Android Keystore key. Android 17 requires the **Nearby devices** permission to reach a home address, so the app asks for it.
- Verified on an Android 17 emulator against a pretend Home Assistant with a fake token: address checks, permission denied then allowed, wrong token, 28.6%, simulated 62%, unavailable, low fuel, 0%, reopening and a lost connection. The token was not found unencrypted in the app's storage. All 8 unit tests passed.
- The owner ran the app on their phone with the real Home Assistant. The **Simulated** reading came through, and it changed to **Unavailable** after the simulator was stopped with Ctrl+C.
- Live vehicle readings in the app were later confirmed, as recorded above.
- Use the Android Studio 2026.2.3 copy in the home folder (`~/android-studio/bin/studio`). The older 2026.2.2 Toolbox copy has no SDK configured and shows an **SDK Problem** message.

## Phase 1 complete: live fuel every 30 seconds, seen on the owner's phone (2026-12-26)
- With the connect-per-reading bridge running against the vehicle, an independent subscriber received **five consecutive live readings of 28.6%** on `passport/fuel`, at gaps of 29.84, 29.83, 30.30 and 29.89 seconds. All were QoS 1 and non-retained. The owner had already confirmed the reading against the dash and seen it on the live Home Assistant card.
- The owner confirmed the live reading appeared on their phone, meeting the roadmap's Phase 1 checkpoint.
- Only a steady level has been observed so far. A changing fuel level, long runs and unattended use are untested. Earlier runs are recorded below.

### How the live test got there
- The owner tested with the vehicle and confirmed live fuel in Home Assistant. Their dashboard screenshot shows the live card, labelled **Sensor**, at **28.6%**. This matches the 2026-12-25 reading.
- The owner's terminal showed adapter voltage 14.3 V, engine RPM 965 / 973 and **28.6%**. The owner confirmed it against the dash, and one reading was sent on `passport/fuel`.
- **The run then ended before a second reading** with `[Errno 110] Connection timed out`: the Bluetooth link stopped responding. The third run below points to an adapter idle dropout.
- The bridge now sends nothing during a dropout, reconnects at the next interval and takes a new reading, stopping after five consecutive failures.
- A second run read 14.3 V, RPM 839 / 845 and 28.6%, sent one confirmed reading and was stopped by the owner. No dropout was shown, but it did not include a second reading.
- The owner confirmed the live card changed to **Unavailable** after stopping the script with Ctrl+C. The transition time was not measured.
- A third run sent **five consecutive live readings of 28.6%**. The Bluetooth link dropped with `[Errno 110]` after every reading and recovered on every subsequent attempt, which verifies reconnection with the vehicle. The pattern points to the adapter dropping idle links. Each dropout skipped a turn, so readings were about 60 seconds apart (estimated from the interval; the terminal has no timestamps). The owner saw a steady 28.6% on the card, then **Unavailable** after Ctrl+C.
- The bridge now connects, reads and disconnects for each update, counting connection time as part of the 30 seconds. All 19 offline tests and compilation passed.

## 3D Passport fuel card running in Home Assistant
- The [dark showroom card](../README.md#3d-passport-fuel-card) combines a rotatable, stylized Platinum White Pearl 2023 EX-L with the `sensor.passport_simulated_fuel` gauge. [Screenshot](images/passport-fuel-card.png) · [Offline preview](../home-assistant/passport-card/preview.html) · [Card YAML](../home-assistant/passport-card/card.example.yaml).
- Verified in a local Chromium preview with example states: dragging, keyboard rotation, reset, the sensor details event, 0%, 62%, 100%, the 15% amber threshold and unavailable handling. Checked widths from 270 to 720 pixels. The preview loaded only the HTML and the card script.
- These checks were repeated after the final model revision (side-profile opening view, see-through glass, roof rails and new wheels). Eight angles around the vehicle rendered cleanly with WebGL and with the Canvas fallback, with no console errors. The screenshot shows this version.
- **Installed in Home Assistant on 2026-12-26.** The file served at `/local/passport-card.js` matched the project copy by SHA-256. With the simulator running, the owner's dashboard showed the card at **62%**, labelled **Simulated**, with the model rotated from its opening view. After simulated updates stopped, the owner confirmed the card changed to **Unavailable**. The exact transition time was not measured.
- The model is illustrative; only the gauge uses sensor data. Live data was first shown on 2026-12-26, as recorded above. The dashboard result below is for the built-in gauge.

## Live fuel test prepared (2026-12-26)
- `bash live-fuel.sh --check` reached the Home Assistant broker and registered **Passport Fuel**. A fresh subscriber received the matching retained configuration at `homeassistant/sensor/passport_pilot_fuel/config` and found no retained readings under `passport/#`.
- `live-fuel.sh` shows one reading and requires confirmation against the dash before anything is sent. Replaying the recorded 2026-12-25 adapter replies with a stand-in MQTT client gave 28.6%: declining sent nothing, and accepting produced non-retained QoS 1 messages for `passport/fuel`. All 16 offline tests and compilation passed.
- The owner ran the same check from a Bazzite terminal, which enters `pilot`. The broker acknowledged the configuration and the script reported ready.
- No vehicle was contacted during preparation. The later live result is recorded above.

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
- At this point, no actual vehicle data had been published to MQTT or confirmed in Home Assistant.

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
1. Phase 3 of the [original roadmap](original-roadmap.md): agree with the owner which parts of the 3D car to build next. A rotating model is already in the app.
2. Compare the app with the dash after driving or refuelling, to check a changing fuel level.
3. Replace the laptop. The owner has an ESP32 and a Raspberry Pi 4. The [comparison](in-car-hardware.md) recommends trying the ESP32 first, starting on the desk. Neither has been tested yet.

## Roadmap notes
Original roadmap is preserved in original-roadmap.md. Generic OBD-II is not a guarantee of door, lock, window or tire data. Phase 2 can display unknown values until validated. A permanent ESP32 needs automotive-rated regulated power, standby current management and secure network access. Remote connectivity away from Wi-Fi requires an intentional network design; do not expose unauthenticated MQTT or Home Assistant to the internet.
