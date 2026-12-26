# Phase 1 · Fuel readings

## First live reading · 2026-12-25

The owner confirmed the Passport was parked outdoors with the ignition on and engine off. The Panlong connected over **Bluetooth Classic** on RFCOMM channel 1. The phone-style BLE connection and a bound `/dev/rfcomm0` device were unnecessary.

```text
2023 Passport → Panlong → Bluetooth Classic (JL_SPP) → Python in pilot → terminal
```

| Read-only check | Observed result |
| --- | --- |
| Adapter identification (`ATI`) | Reported `ELM327 v1.5` |
| Adapter supply voltage (`ATRV`) | 11.7 V with the ignition on; a single reading under load |
| Engine speed (`010C`) | 0 RPM from both responders |
| Supported PIDs (`0120`) | One of two responders advertised fuel level |
| Fuel level (`012F`) | **28.6%**, matching the owner's observation of just above a quarter tank |

Fuel level is a single byte scaled by `100 / 255`. This reading was `73 × 100 / 255 ≈ 28.6%`. A valid zero is an empty tank. Missing, incomplete or conflicting responses must never turn into zero.

The original socket session ended after the fuel response. The reusable bridge was then checked offline against the recorded replies in `pilot`. [Repeat the one-shot reading](../README.md#read-the-passport-once-with-the-paired-panlong) with the owner present. Live MQTT delivery remains to be verified.

## Why RPM sometimes showed `unknown` · 2026-12-25

At idle, both controllers answered each of four engine speed requests. Three pairs differed by 1–4 RPM. The original display required exact agreement, so it hid valid readings whenever they differed.

The bridge now shows distinct readings side by side, for example `Engine RPM: 713 / 715`. Matching replies appear once, including `0` with the engine off. `unknown` means no valid RPM reply was available. The four idle samples passed offline replay, and the owner confirmed the updated script is working. Fuel still requires a single unambiguous value.

## Simulated MQTT check · 2026-12-22

The bridge sent a fixed **simulated 62.0%** through a temporary Mosquitto broker on the same computer. A separate `mosquitto_sub` process listened to `passport/#` so it could see either fuel topic.

```text
Simulator → Python bridge → Mosquitto → mosquitto_sub
                          passport/sim/fuel
```

| Test | Subscriber result |
| --- | --- |
| `--mqtt --once` | One `62.0` on `passport/sim/fuel` |
| `--mqtt` with the default interval | Two `62.0` messages on the same topic, 30.001 seconds apart |

The broker log confirmed QoS 1 (acknowledged delivery) and retain off for all three publications. No messages appeared on the live topic. Home Assistant and the vehicle were outside this test.

The live bridge uses `passport/fuel`. Missing or ambiguous fuel data produces `unknown`; a broken socket stops the bridge. If updates stop, the [example Home Assistant sensors](../home-assistant/mqtt-sensors.example.yaml) are configured to expire after 90 seconds.

## Home Assistant listener check · 2026-12-25

In **MQTT settings**, the owner started listening to `passport/sim/fuel` and used **Publish a packet** to send `62.0` to the same topic. The listener displayed `62.0` with QoS 0 and retain off. A control-character error on the first attempt cleared after manually retyping the topic in both fields.

With the listener still running, the Python bridge in `pilot` sent a separate, non-retained `62.0` on `passport/sim/fuel`. Mosquitto acknowledged the publish at QoS 1. The owner confirmed a second message appeared in Home Assistant without another manual publish.

```text
Python simulator in pilot → Mosquitto → Home Assistant MQTT listener
                            passport/sim/fuel
```

The [one-shot bridge check](../README.md#check-simulated-fuel-in-home-assistant) verifies the simulated message path.

## Home Assistant MQTT discovery · 2026-12-25

The bridge published a retained, QoS 1 [discovery configuration](../home-assistant/simulated-fuel.discovery.json) to `homeassistant/sensor/passport_pilot_sim_fuel/config`. A new MQTT subscriber received the same configuration. The owner then confirmed **Passport Simulated Fuel** displayed **62%** in Home Assistant.

During a two-minute simulation, an independent subscriber received five `62.0` readings at 0.00, 30.01, 60.02, 90.02 and 120.02 seconds. All five were QoS 1 and non-retained. The bridge stopped after the fifth message.

The sensor listens only to `passport/sim/fuel`. It accepts percentages from 0 to 100, maps invalid input to unknown and has a 90-second expiry. Retaining only the configuration allows Home Assistant to rediscover the sensor without replaying an old fuel level.

After the test, a fresh subscriber found no retained fuel reading. The owner confirmed `sensor.passport_simulated_fuel` was `unavailable` in **Developer tools → States** after the expiry window. The last MQTT message can still be visible in the listener.

The [dashboard gauge](../README.md#simulated-fuel-sensor-and-gauge) showed an unavailable warning while the simulator was stopped. After the bridge resumed publishing to `passport/sim/fuel`, the owner confirmed that the same card displayed **62%**. Delivery of real fuel readings on `passport/fuel` remains unverified.

After a subsequent run ended on an unconfirmed publish, the repeating simulator gained bounded retries. An independent subscriber verified three simulated `62.0` readings from `bash simulate-fuel.sh` at 0.00, 30.01 and 60.01 seconds. The test then stopped cleanly. Retry behavior was tested offline with a simulated missing acknowledgement.

## Repeat the local check

With Mosquitto 2.x and its client tools available in **pilot**, open three terminals in the project folder. Enter `distrobox enter pilot` from Bazzite in each one. Run these in order:

1. Start a temporary local-only broker on an unused port. Mosquitto 2.x defaults to loopback when started without a configuration file.
   ```bash
   mosquitto -p 18883 -v
   ```
2. Start the subscriber **before** the bridge. It prints the receipt time, topic, value and delivery flags, then exits after two messages.
   ```bash
   mosquitto_sub -h 127.0.0.1 -p 18883 -t 'passport/#' -q 1 -C 2 -F '%U %t %p qos=%q retain=%r'
   ```
3. Activate the existing environment and point only this simulation at the local broker.
   ```bash
   source ~/Projects/passport/.venv/bin/activate
   MQTT_HOST=127.0.0.1 MQTT_PORT=18883 MQTT_USERNAME= MQTT_PASSWORD= python bridge/fuel_bridge.py --mqtt
   ```

Look for `passport/sim/fuel 62.0 qos=1 retain=0` twice, about 30 seconds apart. Stop the bridge and broker with **Ctrl+C**. For the next check, use [Home Assistant's broker and listener](../README.md#check-simulated-fuel-in-home-assistant).
