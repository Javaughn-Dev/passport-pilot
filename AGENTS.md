# Passport Pilot — OpenCode project instructions

## Mission
Build an original Android companion app for the owner's 2023 Honda Passport, with live read-only diagnostics, a 3D digital twin, and Home Assistant/Mosquitto integration. Later vehicle control is a separate gated phase using professionally installed purpose-built hardware.

Start by reading README.md, docs/current-status.md and docs/original-roadmap.md. The original roadmap preserves the user's design; current-status.md records subsequent decisions and limitations. Do not mark tasks complete until verified.

## Current task
Phase 1: obtain actual fuel level via standard OBD-II, and publish it every 30 seconds to Home Assistant via MQTT. On 2026-12-25 the Panlong returned a dashboard-consistent fuel reading over Bluetooth Classic RFCOMM channel 1 (see docs/current-status.md). Next verify simulated delivery in Home Assistant before an owner-approved live MQTT test. The Zurich remains optional if the owner wants. Do not repeat failed Panlong tests unless new evidence warrants it.

## Environment
- MSI GE76 laptop running Bazzite Linux (immutable host).
- Fedora 45 Distrobox named pilot; existing project at ~/Projects/passport with .venv.
- Prefer user-level Python virtual environments, not global installs.
- Real hardware tests are on the user's laptop, not assumed available here.
- Host BlueZ is accessible inside pilot using DBUS_SYSTEM_BUS_ADDRESS=unix:path=/run/host/run/dbus/system_bus_socket.
- Use distrobox-host-exec bluetoothctl for host pairing when needed.
- Original target for eventual telemetry may be Raspberry Pi or ESP32; do not assume the laptop is a permanent installation.

## Working rules
- Explain commands and where to run them (Bazzite host vs pilot).
- One small task at a time. If blocked for an hour, document the attempts and take the roadmap learning side-task.
- Keep software open source where practical; avoid subscriptions and proprietary diagnostic apps.
- Preserve actual logs and distinguish observed results from assumptions.
- Update docs/current-status.md and the relevant documentation at each verified checkpoint; offer a Git commit (do not push or overwrite remote history without approval).
- Never expose credentials, VINs, MAC addresses, location or private CAN logs in public documentation. Use local environment variables. No hardcoded secrets.
- Run python -m unittest discover -s tests -v and python -m compileall -q bridge tests after Python changes.
- Default to simulation; never label simulation as live vehicle data. Treat unsupported PIDs, disconnects and stale data as unavailable, not zero.
- Do not reinstall the OS, disable SELinux, run privileged containers, or layer host packages without the owner's approval.

## Vehicle safety
- Read-only standardized diagnostic queries during Phase 1. No clearing codes, vehicle actuation, raw CAN injection or bypassing access controls.
- Perform live testing parked, outdoors, with the owner present. Unplug development hardware when finished.
- Phase 4 is listen-only, with automotive-rated interfaces, appropriate power protection and verified bus topology. A diagnostic gateway may hide body CAN data.
- No remote start implementation until a qualified installer verifies compatibility and independent OEM/installer safety interlocks. A garage door sensor is not proof of outdoor location. Never remote-start in enclosed spaces.
- No real control commands on MQTT in this starter project.

## Completion criteria
Real fuel reading verified against actual car, then published to passport/fuel and visible in Home Assistant. If fuel PID 012F is unsupported, document it and propose a safe alternative. Preserve simulation as a clearly separate topic. Do not claim full Honda body status compatibility from generic OBD-II.
