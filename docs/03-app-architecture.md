# How the app and Home Assistant fit together

Passport Pilot never talks to the car directly. The car's readings go to Home Assistant, and the app asks Home Assistant for the latest ones.

```mermaid
flowchart LR
    Car["2023 Passport"] -->|diagnostic port| Panlong["Panlong adapter"]
    Panlong -->|Bluetooth| Laptop["Laptop: Python bridge"]
    Laptop -->|"MQTT, every 30 seconds"| Broker["Mosquitto broker"]
    Broker --> HA["Home Assistant"]
    HA -->|"HTTP, every 10 seconds while open"| App["Passport Pilot app"]
    HA --> Card["Dashboard card"]
```

Every arrow carries information **away** from the car. The bridge does send the car short questions, such as "how full is the tank?", but nothing here can control it.

## Where each piece of data lives

| Data | Question to the car | MQTT topic | Home Assistant entity | Shown in the app |
| --- | --- | --- | --- | --- |
| Fuel level | `012F` | `passport/fuel` | `sensor.passport_fuel` | Percentage and gauge |
| Engine status | `010C` (engine speed) | `passport/engine` | `binary_sensor.passport_engine` | Running, Off or Unavailable |
| Simulated fuel | None, a fixed 62% | `passport/sim/fuel` | `sensor.passport_simulated_fuel` | Under **Simulated** only |
| Simulated engine | None, on or off by choice | `passport/sim/engine` | `binary_sensor.passport_simulated_engine` | Under **Simulated** only |
| Adapter voltage | `ATRV` (answered by the adapter) | Not sent | None | No, laptop terminal only |
| Doors, locks, windows, lights | Not available so far | None | None | No |

The 3D Passport is a picture that reacts to the engine status only. It does not reflect the real car's doors, locks or lights.

## What happens when something stops

The app must never show an old reading as if it were current.

| Problem | Result |
| --- | --- |
| The car or adapter stops answering | The bridge sends nothing. Home Assistant marks the readings unavailable 90 seconds after the last one. |
| The answer is missing or unclear | It is sent as `unknown`, never as 0% or Off. |
| The laptop is off or out of range | Same as the car not answering. |
| The app can't reach Home Assistant | The app shows **Unavailable** and explains why. |
| The ignition is off | The car doesn't answer, so the app shows **Unavailable**, not **Off**. |

## Inside the app

| File | Job |
| --- | --- |
| `MainActivity.kt` | Starts the app and picks the setup page or the main page |
| `ui/SetupScreen.kt` | Takes the address and token, and tests them before saving |
| `ui/FuelScreen.kt` | The main page. Asks for new readings and shows them |
| `ui/FuelGauge.kt` | Draws the segmented gauge |
| `ui/CarView.kt` | Shows the 3D Passport, using the same model as the dashboard card |
| `assets/engine-effects.js` | Makes the 3D Passport tremble, sit still or go dim to match the engine reading |
| `data/HomeAssistant.kt` | Asks Home Assistant for readings and checks the answers |
| `data/ConnectionStore.kt` | Saves the address, and the token in encrypted form |
| `LocalNetworkPermission.kt` | Handles Android 17's permission to reach the home network |

To change something, start with the [guide for non-coders](../android/README.md).

## Keeping it private

- The token is typed in on the phone, encrypted there, and never stored in this project.
- A Home Assistant token gives the same access as the user who made it, not just the fuel level. If the phone is lost, delete the token in Home Assistant.
- The app accepts unencrypted `http://` only for home network addresses. On that network, the token itself is not encrypted while it travels.
- The app works only at home for now. Use elsewhere needs a secure connection, planned for later.
