# Project "Passport Pilot" 🚗
### A plan to build my own app that controls my 2023 Honda Passport

**The big picture, in three boxes:**

1. **The Translator** (lives in the car) — a small $6 computer chip that listens to the car's secret party-line and also learns to press the car's buttons.
2. **The Brain** (lives in your house) — a free program called Home Assistant that keeps track of everything and follows rules, like "if the car door opens at night, tell me."
3. **The Remote Control** (your phone) — the app YOU write, showing a 3D picture of your car with doors opening and lights flashing for real.

Everything you build gets written down as documentation, and all that documentation becomes the shiny project on your resume website.

---

## Part 1: The Free Software Shopping List (all $0)

| Software | What it is (simple words) | Job in our project |
|---|---|---|
| **Home Assistant** | A free "house brain" program | The hub — remembers the car's state, runs rules |
| **Raspberry Pi Imager** | Tool that prepares the brain's tiny computer | Put Home Assistant onto a Raspberry Pi (or use an old PC) |
| **ESPHome** | Makes car-translator chips easy to program | Programs the ESP32 chip without hard coding |
| **Mosquitto** | A free "mail room" for messages (called MQTT) | Passes messages between the car, the brain, and your app |
| **Android Studio** | The workshop where Android apps are built | You'll write your app here |
| **Kotlin + Jetpack Compose** | The language + building blocks for pretty apps | Your app's screen, buttons, and drawings |
| **SceneView (or Three.js)** | Displays spinning 3D models on a screen | Your 3D car |
| **Blender** | Free 3D modeling studio | Build/edit the 3D model of your Passport |
| **VS Code** | The notebook where programmers write code | Editing code and documentation |
| **Git + GitHub** | A time machine + filing cabinet for code | Saves every version of your work, hosts it publicly |
| **MkDocs Material** | Turns writing into a clean website | Your documentation site (free hosting on GitHub Pages) |
| **python-OBD** | Free tool that talks to the car's diagnostic plug | Reads fuel, battery, engine info |
| **Draw.io (diagrams.net)** | Free drawing tool for blueprints | Draws the architecture diagrams for your docs |

---

## Part 2: The Hardware Shopping List (one-time cost, no monthly fees)

| Item | Approx. cost | What it does |
|---|---|---|
| **BLE OBD-II dongle** | ~$15 | Plugs under your dashboard; reads the car's health messages (no wires cut, totally safe) |
| **ESP32 chip** | ~$6–10 | Tiny computer that becomes the Translator |
| **MCP2515 CAN module** | ~$5 | Lets the ESP32 listen to the car's party-line |
| **Raspberry Pi** (if you don't have one) | ~$45–80 | Runs the Brain; any spare old laptop works too |
| **Micro USB cables, jumper wires, breadboard** | ~$15 | Connects everything during experiments |
| *(Later)* **Fortin EVO-ONE + Passport T-harness** | ~$110–160 | The "robot finger" for real remote start — Phase 5, buy only when you get there |

---

## Part 3: The Rules of the Project

1. **Never cut car wires until Phase 5.** Reading is safe. Touching can cause expensive mistakes — we practice on a toy first.
2. **One small task at a time.** Each task takes 30 minutes to 3 hours. If something feels huge, it needs to be cut smaller.
3. **Write the doc the same day you finish the task.** Future-you (and future employers) must see the journey, not just the result.
4. **Commit to GitHub at every task's end** — small wins, saved often.
5. **If stuck for more than 1 hour:** write down what you tried, then take the "learn instead" side-task listed in that phase.
6. Nothing goes live that can start the engine until the safety checks in Phase 5 pass.

---

## Part 4: The Roadmap — 6 Phases, Small Tasks Each

### 🧱 Phase 0 — Set Up Your Workshop (Weekend 1)
- [ ] **0.1** Create a GitHub account (if needed) and a new repository called `passport-pilot`
- [ ] **0.2** Install VS Code, and sign in to GitHub from it
- [ ] **0.3** Install Android Studio (big download — start it, then do 0.4 while waiting)
- [ ] **0.4** Install Home Assistant on a Raspberry Pi or spare computer, and open its web page
- [ ] **0.5** In GitHub, create a `docs/` folder and write `docs/00-overview.md`: 5 sentences about what this project is (this is documentation #1!)
- [ ] **0.6** Create a free account on diagrams.net and sketch the Three Boxes picture — export it as `docs/images/architecture.png`
- [ ] ✅ **Checkpoint:** Your app workshop, brain, and code time-machine all exist and one doc page is online.

### 🔌 Phase 1 — Listen to the Car (Weekend 2–3)
- [ ] **1.1** Plug the OBD-II dongle into your Passport (port is under the dash, left of steering wheel) and pair it with your phone — just to prove it works
- [ ] **1.2** Install a free app called "Torque Lite" or similar to *see* live data from your car — screenshot the fuel level and engine RPM
- [ ] **1.3** On the Raspberry Pi, install Python and the `python-OBD` library; run a test script that prints fuel level in the terminal
- [ ] **1.4** Install the Mosquitto "mail room"; send a fake test message to it and watch it arrive
- [ ] **1.5** Connect the two: change your Python script so fuel level is *mailed* to Mosquitto every 30 seconds
- [ ] **1.6** Connect Mosquitto to Home Assistant; make a card on your HA dashboard showing your car's fuel
- [ ] **1.7** 📄 Write `docs/01-obd-data.md`: what data you can read, what it looks like, and a diagram
- [ ] **🛟 If stuck:** the task "learn what CAN and OBD mean" — write `docs/02-glossary.md` defining CAN bus, OBD-II, MQTT, and API in your own words (employers love glossaries that show you can explain things simply)
- [ ] ✅ **Checkpoint:** You look at your phone and see real fuel data from the real car. Magic!

### 📱 Phase 2 — Your First App (Weekend 4–6)
- [ ] **2.1** In Android Studio, make the "Hello World" app and run it on your own phone
- [ ] **2.2** Create a Home Assistant "long-lived access token" (a special password for your app — write in docs why you never share it)
- [ ] **2.3** Make your app log in to Home Assistant and fetch the fuel-level number, showing it in plain text
- [ ] **2.4** Add a second screen item: engine running (yes/no), then door lock status
- [ ] **2.5** Turn the numbers into a clean dashboard screen with Compose cards ("Fuel: 62%") — polish it like a real product
- [ ] **2.6** Add the "pull to refresh" gesture and a loading spinner
- [ ] **2.7** 📄 Write `docs/03-app-architecture.md`: a diagram of App ↔ Home Assistant, plus a table of every piece of car data and where it lives
- [ ] **✅ Checkpoint:** Your self-made app on your real phone shows live info from your real car.

### 🎨 Phase 3 — The 3D Car (Weekend 7–10) — *the showpiece*
- [ ] **3.1** Install Blender and do the "donut tutorial" (the famous free first lesson) — 2 sessions
- [ ] **3.2** Get a Passport 3D model: search Sketchfab/Cults3D for a free-to-use SUV model, or block out a simple stylized one from photos — keep it LOW detail; stylized beats realistic
- [ ] **3.3** Name the parts in Blender the way the app expects: `door_fl`, `door_fr`, `tailgate`, `headlight_l`, `headlight_r`, `glass` — export as `.glb`
- [ ] **3.4** Add a small animation for each door so it swings open along its hinge (hurt arms in Blender = pivots)
- [ ] **3.5** Put SceneView in your app and display the parked 3D car that you can spin with your finger
- [ ] **3.6** Wire ONE thing: when the car is locked/unlocked, the 3D mirrors glow or dim
- [ ] **3.7** Wire the rest: doors, tailgate, headlights-if-known, engine (subtle vibration/exhaust shimmer)
- [ ] **3.8** Design the honesty rule: things the car *doesn't* report (like window positions) get dimmed + a small "?" badge instead of pretending — this is a professional-grade UX decision; document it!
- [ ] **3.9** 📄 Write `docs/04-3d-twin.md`: screenshots at each step, the node naming scheme, the honesty rule and why
- [ ] **✅ Checkpoint:** Open your app, spin the 3D car, and watch the driver door swing open the moment you open the real one. Take a video — this is your resume hero image.

### 🕹️ Phase 4 — Make the Car Listen (Weekend 11–14) — *commands, safely*
- [ ] **4.1** Wire the ESP32 + MCP2515 on a *desk*, powered by USB, never in the car yet; send yourself a test CAN message
- [ ] **4.2** Train safely: use the MCP2515 to just *listen* to the dongle-fed messages; log every message with timestamps (`docs/can-log/`)
- [ ] **4.3** Plug into the Passport's OBD port in LISTEN-ONLY mode; capture what changes when you lock, unlock, open doors, remote-start with the key fob
- [ ] **4.4** Put ESPHome on the ESP32 so it publishes these events to Home Assistant instantly
- [ ] **4.5** Make the 3D car react to *real* CAN events instead of dongle guesses (big upgrade — celebrate)
- [ ] **4.6** 📄 Write `docs/05-can-notes.md`: a table of discovered message patterns per event. This reverse-engineering writeup is GOLD for a resume — real firmware security researchers do exactly this
- [ ] **⚠️ Safety stop:** We deliberately do NOT *send* messages onto the car's party-line here. Injecting fake "unlock" messages can confuse or strand the car. That's what Phase 5's proper hardware is for.
- [ ] **✅ Checkpoint:** Your car is now a broadcaster and your 3D twin follows it live.

### 🚀 Phase 5 — Real Control (Weekend 15–18) — *only after everything else works*
- [ ] **5.1** Decision memo first: write `docs/06-control-decision.md` comparing (a) Fortin EVO-ONE hardware wired by a professional installer, (b) DIY wiring with its risks, (c) staying read-only. Choose consciously.
- [ ] **5.2** Buy the EVO-ONE with the 2019–2024 Passport T-harness; get quotes from an installer (typical install fee applies — this is the one part pros do better)
- [ ] **5.3** Read the installer's pin-out sheets; identify which wires carry lock/unlock/start triggers and which ESP32 pins will touch them — document with `docs/07-wiring.md` + photos
- [ ] **5.4** Connect ESP32 to the module's data link on the bench; practice triggering a relay until it's boring
- [ ] **5.5** Install in car; TEST ORDER: trunk-pop first (safest), then lock/unlock, then remote start LAST
- [ ] **5.6** Add the two safety features BEFORE first remote start from the app: (1) a PIN or fingerprint required to unlock, (2) a "not in garage" interlock using your garage-door sensor
- [ ] **5.7** Add app command buttons, each with: send command → wait for confirmation → update 3D car
- [ ] **5.8** 📄 Write `docs/08-safety-design.md` explaining the two-lock rule and why remote-start-in-closed-spaces kills people (carbon monoxide — every real car app ships this warning)
- [ ] **✅ Checkpoint:** Press a button on YOUR app, watch YOUR car start, watch the 3D twin light up. Record the video.

### 🌍 Phase 6 — Documentation Site & Resume Polish (Weekend 19–20)
- [ ] **6.1** Collect every `docs/*.md` into MkDocs; pick the Material theme (free)
- [ ] **6.2** Write the front page: the elevator pitch, a GIF of the 3D car reacting, and the Three Boxes diagram
- [ ] **6.3** Publish free on GitHub Pages → `yourname.github.io/passport-pilot`
- [ ] **6.4** Write `docs/09-retrospective.md`: what broke, what you learned, what you'd redo — hiring managers read these
- [ ] **6.5** Resume bullet draft: "Designed and built an Android vehicle-companion app with live CAN-bus telemetry, a 3D digital twin, and Home Assistant integration; documented the full stack publicly" + link
- [ ] **✅ Final checkpoint:** A stranger could visit your site and understand the whole project in 3 minutes.

---

## Part 5: Documentation Tracker (fill in as you go)

| # | Document | Phase | Written? |
|---|---|---|---|
| 0 | Overview & architecture diagram | 0 | ☐ |
| 1 | OBD data findings | 1 | ☐ |
| 2 | Plain-words glossary | 1 | ☐ |
| 3 | App architecture | 2 | ☐ |
| 4 | 3D twin design & honesty rule | 3 | ☐ |
| 5 | CAN-bus discovery notes | 4 | ☐ |
| 6 | Control-approach decision memo | 5 | ☐ |
| 7 | Wiring & install record | 5 | ☐ |
| 8 | Safety design | 5 | ☐ |
| 9 | Retrospective | 6 | ☐ |

## Part 6: Risk List (what could go wrong & the plan)

- **Car battery drain** → Translator sleeps when the car sleeps; measure idle draw before declaring victory.
- **Confusing the car with bad commands** → Phase 4 is listen-only; control comes only through purpose-built hardware in Phase 5.
- **Bricking the ESP32** → They're ~$6. Breathe, reflash, continue.
- **Losing motivation mid-project** → Each checkpoint has a "demo-able win" — film each one; momentum comes from watching the playlist grow.
- **Warranty worry** → Nothing gets spliced until Phase 5, and then professional installation is on the table; reading the car (Phases 1–4) changes nothing.
