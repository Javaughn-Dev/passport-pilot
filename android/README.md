# Passport Pilot app: a guide for non-coders

The app asks Home Assistant for the fuel level, engine status, doors and lock, and shows them. It only reads. It cannot control the car.

```text
Passport → ESP32 → Home Assistant → this app
```

## Where to change things

All of these are under `app/src/main/`. Look for **SAFE TO CHANGE** in the comments.

| I want to change... | Open this file |
| --- | --- |
| Colors | `java/com/passportpilot/app/ui/theme/Color.kt` |
| Titles, wording or layout of the main page | `java/com/passportpilot/app/ui/FuelScreen.kt` |
| The fuel gauge's blocks | `java/com/passportpilot/app/ui/FuelGauge.kt` |
| The size of the car area | Search for `CarView(` in `FuelScreen.kt` |
| When the gauge turns amber, or how often it checks | Near the top of `FuelScreen.kt` |
| The names on the two source buttons | `java/com/passportpilot/app/data/HomeAssistant.kt` |
| The door names | `java/com/passportpilot/app/data/Doors.kt` |
| How fast the 3D doors swing, and where the car turns when one opens | Near the top of `home-assistant/passport-card/passport-card.js` |
| The car's trembling and exhaust | Near the top of `assets/engine-effects.js` |
| The setup page | `java/com/passportpilot/app/ui/SetupScreen.kt` |
| The app's name on the phone | `res/values/strings.xml` |

Change these only with help:

- `ConnectionStore.kt` keeps the access token encrypted.
- `cleanAddress`, `parseFuelReading` and `parseEngineReading` in `HomeAssistant.kt`, and `parseOnOff` in `Doors.kt`, are safety rules.
- `CarView.kt` and `assets/car.html` show the 3D car in a locked-down mini browser.
- `home-assistant/passport-card/`, at the top of the project, holds the 3D car: `passport.glb` is the model and `passport-card.js` draws it. The app and the Home Assistant card share them. The settings near the top of `passport-card.js` are safe to change, such as the starting angle and brightness.
- `AndroidManifest.xml` lists what the app is allowed to do.

## How to make a change

1. Open the `android` folder in Android Studio 2026.2.3.
2. Edit one small thing. **Ctrl+Z** undoes it.
3. For design changes, open `FuelScreen.kt` and choose **Split** at the top right to see a preview. The 3D car only appears on a phone.
4. Connect the phone and click the green **Run ▶** button.
5. After editing `HomeAssistant.kt`, right-click `HomeAssistantTest.kt` (under `app/src/test`) and choose **Run**. Green means the safety rules still hold.

Red underlines mean Android Studio doesn't understand something, often a missing quote, comma or bracket. If you get lost, right-click the file and choose **Git → Rollback** to return to the last commit.

## Words you'll meet

| Word | Meaning |
| --- | --- |
| Kotlin | The programming language used here |
| Compose | The toolkit that draws the screens |
| Function (`fun`) | A named set of steps |
| Composable | A function that draws part of the screen |
| State | A value the screen watches, redrawing when it changes |
| Gradle | The tool that turns the code into an app |
| Token | A password-like key that lets the app into Home Assistant |

## Keep the token private

Enter it only on the phone. Never put it in these files, a chat or a screenshot. If it leaks, delete it in Home Assistant under **your name → Security → Long-lived access tokens**, then make a new one.

At home the app uses `http://`, which isn't encrypted, so only use it on Wi-Fi you trust. The app refuses `http://` for addresses outside a home network.
