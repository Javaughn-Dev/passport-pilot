# Passport Pilot

## What is this?
Passport Pilot is a personal project to build an Android app that talks to my
2023 Honda Passport. The app shows a 3D model of the car that reacts to the
real vehicle — doors opening, engine starting — and displays live data like
fuel level and battery health.

## How it works (three boxes)
1. **The Translator** — an ESP32 microcomputer inside the car that listens
   to the vehicle's CAN bus and reports what it hears.
2. **The Brain** — Home Assistant (running on Proxmox) receives the car's
   data, stores it, and follows rules.
3. **The Remote Control** — an Android app I'm building from scratch,
   with a live 3D twin of the car.

## Goals
- [ ] Read live vehicle data (fuel, battery, engine status)
- [ ] Show a 3D model that mirrors the real car
- [ ] Learn embedded systems, networking, and app development
- [ ] Document everything, and publish this project on my resume site

## Status
Phase 0 — Project setup (in progress)

## Tech stack
Home Assistant · ESPHome · Kotlin · Jetpack Compose · MQTT · Blender · Git
