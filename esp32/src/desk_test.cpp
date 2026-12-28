/*
 * desk_test.cpp: checks that the ESP32 can reach Home Assistant.
 *
 * This program never contacts the car. Every 30 seconds it sends made-up
 * readings to Home Assistant over Wi-Fi, using only the "simulated" topics.
 *
 * To test the encrypted tunnel, use: bash load-esp32.sh desk --hotspot
 * It then ignores your home Wi-Fi and uses only the phone hotspot.
 *
 * Pressing the board's BOOT button (marked IO0) switches the pretend engine on or off.
 *
 * An ESP32 program has two main parts:
 *   setup()  runs once, when the board gets power
 *   loop()   runs over and over until the power goes off
 *
 * To load it onto the board, run this from the project folder: bash load-esp32.sh desk
 */
#include "home_assistant.h"

// ---- SAFE TO CHANGE: save, then run bash load-esp32.sh desk again ----

// The pretend fuel level. The laptop simulator uses 62, so 55 shows this came from the ESP32.
const float SIMULATED_FUEL = 55.0;

// Time between readings, in milliseconds (30000 = 30 seconds). Home Assistant shows
// "Unavailable" after 90 seconds without one, so keep this well below 90000.
#ifndef SEND_EVERY_MS
#define SEND_EVERY_MS 30000
#endif
const unsigned long SEND_EVERY = SEND_EVERY_MS;

// ---- Change these only with help ----

// "sim" keeps pretend readings away from the real car's topics.
const char FUEL_TOPIC[] = "passport/sim/fuel";
const char ENGINE_TOPIC[] = "passport/sim/engine";

const int BOOT_BUTTON = 0;  // The BOOT button is wired to pin 0.

bool engineRunning = true;     // The pretend engine starts as running.
bool buttonWasDown = false;
bool sendNow = true;           // Send the first reading straight away.
unsigned long lastAttempt = 0; // When we last tried to send, in milliseconds since power-on.

/** Sends both pretend readings. If anything fails, nothing is saved up to be sent late. */
void sendReadings() {
#ifdef HOTSPOT_ONLY
  stopNetwork();  // Start fresh each time, as the real program does.
#endif
  if (!connectWifi() || !connectMqtt()) return;
  if (!send("SIMULATED", FUEL_TOPIC, String(SIMULATED_FUEL, 1)) ||
      !send("SIMULATED", ENGINE_TOPIC, engineRunning ? "ON" : "OFF")) {
    mqtt.disconnect();  // Start with a fresh connection next time.
  }
}

/** Switches the pretend engine each time the BOOT button is pressed. */
void checkButton() {
  bool isDown = digitalRead(BOOT_BUTTON) == LOW;  // This button reads LOW when pressed.
  if (isDown && !buttonWasDown) {
    engineRunning = !engineRunning;
    sendNow = true;
    Serial.printf("Button pressed: pretend engine is now %s\n", engineRunning ? "RUNNING" : "OFF");
  }
  buttonWasDown = isDown;
}

void setup() {
  Serial.begin(115200);  // Lets the board print messages to the laptop over USB.
  Serial.println("\nPassport Pilot ESP32: DESK TEST, simulated readings only");

  pinMode(BOOT_BUTTON, INPUT_PULLUP);
  startNetwork();
}

void loop() {
  mqtt.loop();  // Keeps the MQTT connection alive.
  checkButton();

  if (sendNow || millis() - lastAttempt >= SEND_EVERY) {
    sendNow = false;
    lastAttempt = millis();
    sendReadings();
  }
  delay(20);  // A short rest. It also stops one button press counting twice.
}
