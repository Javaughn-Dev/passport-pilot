# Which small computer should replace the laptop?

Written 2026-12-26. This is a comparison, not a test result: neither board has been tried with the car yet. See [current status](current-status.md) for test progress.

**Recommendation: use the ESP32 in the car, and keep the Raspberry Pi 4 indoors as a spare or test computer.** It only pays off if the ESP32 can talk to the Panlong reliably, so test that first.

## Side by side

| | ESP32 | Raspberry Pi 4 |
| --- | --- | --- |
| Works with the Panlong? | Should. The original ESP32 supports Bluetooth Classic, which the Panlong uses [1] | Should. Linux, like the laptop |
| Our existing Python bridge | Must be rewritten as a small ESP32 program | Should run with few changes |
| ESPHome (named in the roadmap) | Not for this job. Its Bluetooth support is for BLE, a different kind [2] | Not needed |
| Bluetooth and Wi-Fi together | Supported, but they take turns on one radio [3] | Supported |
| Power | Roughly 0.5 W (estimate, to be measured) | About 3 W idle [4] |
| After power comes on | Ready in seconds | Needs to start Linux first |
| Power cut without warning | Copes well. Nothing is being saved | Can damage files on the memory card unless set up as read-only |
| Updates and upkeep | One small program | A whole Linux system |
| Extra cost | Little: a USB cable and a good 12 V USB charger | The same, plus a charger that can supply 3 A |

The Pi is easier to program, but the ESP32 suits a car better: it uses less power and doesn't mind being switched off suddenly.

## Powering it without draining the battery

- Use a USB charger in a 12 V socket that **turns off with the car**. This is for testing. The hardwired plan is below.
- **Check the socket first.** Plug in a phone charger, turn the car off, lock it and look again after 15 minutes. If it still charges, don't use that socket for this.
- For scale, a Pi left on all day uses about 3 W × 24 h ÷ 12.5 V ≈ **6 Ah a day**, before charger losses. That could flatten a car battery within days to weeks, depending on its size and health.
- The Panlong is separate. It normally draws a little power from the diagnostic port even with the car off, and we haven't measured how much. Keep unplugging it when finished.

## Owner's plan: a SIM card and a hardwired supply

Added after the owner asked to keep the device connected everywhere and wire it into the car without draining the battery. Nothing here has been bought or tested.

**Mobile data.** The owner's ESP32 has no SIM slot. Use it for the desk and parked tests, then move the program to a board that has an ESP32 and a 4G modem together.

- It must use the **original ESP32**. Boards named **S3** have no Bluetooth Classic, so they can't talk to the Panlong [1]. LilyGO sells both kinds with similar names [5].
- Check the modem model against the mobile carrier's bands and approved devices **before** buying. Some carriers refuse unapproved devices.
- Data use should be small, probably tens of MB a month or less (estimate).

**Getting to Home Assistant safely.** On mobile data the device is outside the home network. **Do not open the home MQTT port to the internet.** Instead, the device sends encrypted MQTT to a hosted broker, and the home Mosquitto broker connects out to collect it. The hosting company would then handle the readings, so the owner must agree to that first. The app also needs a secure `https://` address to work away from home.

**Wiring.** Use a fuse tap on a fuse that is **live only with the ignition on**, feeding an automotive 12 V to 5 V converter.

- The new device then uses no battery power when parked. Little is lost, because the car doesn't answer with the ignition off anyway.
- No factory wires are cut. The tap has its own small fuse, sized for the converter and wire.
- Never use an airbag (SRS), brake or engine fuse, and route wires clear of airbags and pedals.
- The owner should have a car audio or alarm installer fit it, or check the plan first.
- **The Panlong is not covered by this.** The diagnostic port normally has power all the time. Measure its draw with the car asleep, or use an extension cable with a power switch, before leaving it plugged in.

Always-on power with a low-voltage cutoff is only worth adding if there is something to report while parked, such as location or battery voltage.

## Update 2026-12-27: stay connected while parked

The owner will use a T-Mobile SIM, has WireGuard on their OPNsense router, and wants the device to stay online with the car off. Later goals are remote start and the state of windows, tailgate and lights. This **replaces** the ignition-switched wiring and hosted broker ideas above. Nothing here has been bought, built or tested.

- **Data path:** the device connects home through WireGuard, limited to the MQTT broker. No hosted broker is needed. Tested with simulated readings over a phone hotspot; see [current status](current-status.md). The 4G modem will need its own network code, because the tunnel currently runs only over the ESP32's Wi-Fi.
- **Power:** always-on fused power, an automotive converter with low-voltage cutoff, and a device that sleeps between check-ins. The goal is an average below about 20 mA at 12 V (0.5 Ah a day), including the Panlong. This must be measured.
- **Don't keep asking a parked car questions.** Diagnostic requests may keep its computers awake and drain the battery.
- **Body status** is not available from the Panlong readings used now. Purpose-built remote start modules often report doors, tailgate and lock state. Windows and lights are unconfirmed for this car.
- **Control stays in Phase 5:** a professionally installed remote start module does the starting, with its own safety checks. The ESP32 only asks the module, and never sends messages onto the car's network.

## Away from home

With Wi-Fi only, before a SIM card is added, the ESP32 sends readings over the home network, so updates stop when the car drives out of range and resume when it returns. The parking spot needs a usable Wi-Fi signal.

**With the ignition off, the car doesn't answer.** The app therefore shows **Unavailable** about 90 seconds after parking, whichever board is used. To make it useful all day, a later step could add a clearly labelled **last known** level, such as "28.6%, read 2 hours ago".

## The owner's parts, from a photo

- **ESP32 board:** USB-C, on a screw-terminal base in a blue 3D-printed box. Reading it over USB confirmed the original ESP32, the kind we need.
- **Blue CAN board:** looks like the MCP2515 module from the roadmap. **It isn't needed for this step. Leave it disconnected from the car.** Before any Phase 4 use:
  - These boards commonly use a 5 V CAN chip, while ESP32 pins are 3.3 V, so they must not simply be wired together.
  - The jumper marked J1 normally adds a 120 ohm resistor. That is useful on a desk, but must not be added to a car's network.
  - It isn't automotive-rated. The project's safety rules require an interface that is.
- **Box:** if it's printed in PLA, it can soften in a hot car. PETG or ASA is safer. Keep it out of the sun, away from the pedals and clear of airbags.

## Suggested order

1. **On the desk:** connect the ESP32 to the laptop by USB and confirm the chip type. **Done.**
2. **On the desk:** send clearly labelled simulated readings from the ESP32 to Home Assistant over Wi-Fi. **Done.**
3. **Parked at the car, outdoors:** read fuel and engine speed through the Panlong, powered from the laptop. Only the same read-only questions as now.
4. **Parked:** leave it running for an hour to check that it reconnects reliably.
5. **Then decide** about leaving it in the car or using it while driving. All testing so far has been parked.
6. **Last:** move to a 4G board, then hardwire it once everything has worked on USB power.

If step 3 fails and can't be fixed, use the Raspberry Pi with the existing Python bridge.

The ESP32 will hold the Wi-Fi password and an MQTT login. Give it its own MQTT login, limited to the Passport topics if possible, and never commit either password.

## Sources

1. [Espressif: BluetoothSerial library](https://github.com/espressif/arduino-esp32/blob/master/libraries/BluetoothSerial/README.md). It can also connect to a chosen address and channel, which our Panlong needs.
2. [ESPHome: ESP32 BLE](https://esphome.io/components/esp32_ble/)
3. [Espressif: Wi-Fi and Bluetooth coexistence](https://docs.espressif.com/projects/esp-idf/en/stable/esp32/api-guides/coexist.html)
4. [Raspberry Pi: power supplies](https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/computers/raspberry-pi/power-supplies.adoc). Average idle current 0.6 A at 5 V.
5. [LilyGO modem boards](https://github.com/Xinyuan-LilyGO/LilyGo-Modem-Series), listed separately as ESP32 and ESP32-S3 versions.

Points without a number are general engineering knowledge and have not been checked against a source or tested here.
