/*
 * passport.cpp: the finished program. It sends the real car's readings to Home Assistant.
 *
 * Every 30 seconds it:
 *   1. asks the car for the fuel level and engine speed, through the Panlong (read-only)
 *   2. switches Wi-Fi on and sends the answers to Home Assistant
 *   3. switches Wi-Fi off again, and forgets the answers
 *
 * Bluetooth and Wi-Fi share one radio on this board, so they take turns.
 *
 * If any step fails, it sends nothing and tries again soon. Home Assistant then shows
 * "Unavailable" about 90 seconds after the last reading. An old reading is never sent again.
 *
 * To load it: bash load-esp32.sh live
 */
#include <esp_task_wdt.h>

#include "home_assistant.h"
#include "panlong.h"

// ---- SAFE TO CHANGE ----

// Time between readings, in milliseconds. Keep it well below 90000 (90 seconds).
const unsigned long READ_EVERY = 30000;
const unsigned long RETRY_AFTER = 10000;  // How soon to try again after a failure.

// ---- Change these only with help ----

// The real car's topics. Rehearsals at home use a different start, so they can't look real.
#ifndef TOPIC_START
#define TOPIC_START "passport"
#endif
const char FUEL_TOPIC[] = TOPIC_START "/fuel";
const char ENGINE_TOPIC[] = TOPIC_START "/engine";

// If the program ever freezes for this many seconds, the board restarts itself.
const int RESTART_IF_STUCK = 180;

unsigned long nextReading = 0;
int number = 0, sent = 0, failed = 0;

/** Sends one set of answers. Returns true if Home Assistant's broker confirmed all of it. */
bool sendReading(const CarReading &reading) {
  if (!connectWifi() || !connectMqtt()) return false;

  // Home Assistant expects ON or OFF. Anything unclear is sent as "unknown", never as 0 or OFF.
  String fuel = reading.fuelIsClear ? String(reading.fuel, 1) : String("unknown");
  String engine = "unknown";
  if (strcmp(reading.engine, "Running") == 0) engine = "ON";
  if (strcmp(reading.engine, "Off") == 0) engine = "OFF";

  return send("LIVE", FUEL_TOPIC, fuel) && send("LIVE", ENGINE_TOPIC, engine);
}

/** Hangs up and switches Wi-Fi off, which leaves the radio free for Bluetooth. */
void stopNetwork() {
  mqtt.disconnect();
  WiFi.disconnect(true);  // true = switch the Wi-Fi radio off too.
}

void setup() {
  Serial.begin(115200);  // Lets the board print messages to the laptop over USB.
  Serial.println("\nPassport Pilot ESP32: LIVE. Read-only. Sends real readings to Home Assistant.");
  esp_task_wdt_init(RESTART_IF_STUCK, true);
  esp_task_wdt_add(NULL);  // Watch this program.
  startNetwork();
  stopNetwork();  // Wi-Fi stays off until there is something to send.
  startPanlong();
}

void loop() {
  esp_task_wdt_reset();  // Tells the watchdog that we aren't stuck.
  if ((long)(millis() - nextReading) < 0) {  // Not time yet.
    delay(50);
    return;
  }
  unsigned long started = millis();
  Serial.printf("\nReading %d\n", ++number);

  // Joining Wi-Fi takes a few seconds, so a reading is still fresh when it is sent.
  CarReading reading;
  bool worked = readCar(reading) && sendReading(reading);
  stopNetwork();
  worked ? sent++ : failed++;
  Serial.printf("  %s after %.1f seconds. So far: %d sent, %d failed. Free memory: %u KB.\n",
                worked ? "Done" : "FAILED, nothing more sent", (millis() - started) / 1000.0, sent, failed,
                ESP.getFreeHeap() / 1024);
  nextReading = worked ? started + READ_EVERY : millis() + RETRY_AFTER;
}
