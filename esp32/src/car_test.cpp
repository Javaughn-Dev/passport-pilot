/*
 * car_test.cpp: checks that the ESP32 can read the car through the Panlong adapter.
 *
 * Every 30 seconds it shows the fuel level and engine speed on the laptop. It has no Wi-Fi code,
 * so it can't send anything to Home Assistant. The questions it asks are in panlong.h.
 *
 * USE IT PARKED OUTDOORS, with the parking brake on and the ignition ON.
 * To load it: bash load-esp32.sh car
 * To see its messages again later: bash load-esp32.sh watch
 */
#include "panlong.h"

// ---- SAFE TO CHANGE ----
const unsigned long READ_EVERY = 30000;   // Time between readings, in milliseconds.
const unsigned long RETRY_AFTER = 10000;  // How soon to try again after a failure.

unsigned long nextReading = 0;
int number = 0, good = 0, failed = 0;

void setup() {
  Serial.begin(115200);  // Lets the board print messages to the laptop over USB.
  Serial.println("\nPassport Pilot ESP32: CAR TEST. Read-only. Nothing is sent to Home Assistant.");
  startPanlong();
}

void loop() {
  if ((long)(millis() - nextReading) < 0) {  // Not time yet.
    delay(50);
    return;
  }
  unsigned long started = millis();
  Serial.printf("\nReading %d\n", ++number);

  CarReading reading;
  bool worked = readCar(reading) && reading.fuelIsClear;
  worked ? good++ : failed++;
  Serial.printf("  %s after %.1f seconds. So far: %d good, %d failed.\n", worked ? "Done" : "FAILED",
                (millis() - started) / 1000.0, good, failed);
  nextReading = worked ? started + READ_EVERY : millis() + RETRY_AFTER;
}
