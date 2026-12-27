/*
 * desk_test.cpp: checks that the ESP32 can reach Home Assistant.
 *
 * This program never contacts the car. Every 30 seconds it sends made-up
 * readings to Home Assistant over Wi-Fi, using only the "simulated" topics.
 *
 * Pressing the board's BOOT button (marked IO0) switches the pretend engine on or off.
 *
 * An ESP32 program has two main parts:
 *   setup()  runs once, when the board gets power
 *   loop()   runs over and over until the power goes off
 *
 * To load it onto the board, run this from the project folder: bash load-esp32.sh desk
 */
#include <Arduino.h>
#include <MQTT.h>
#include <WiFi.h>

// Your Wi-Fi and MQTT logins. load-esp32.sh creates this private file. It never goes to GitHub.
#include "secrets.h"

// ---- SAFE TO CHANGE: save, then run bash load-esp32.sh desk again ----

// The pretend fuel level. The laptop simulator uses 62, so 55 shows this came from the ESP32.
const float SIMULATED_FUEL = 55.0;

// Time between readings, in milliseconds (30000 = 30 seconds). Home Assistant shows
// "Unavailable" after 90 seconds without one, so keep this well below 90000.
const unsigned long SEND_EVERY = 30000;

// ---- Change these only with help ----

// "sim" keeps pretend readings away from the real car's topics.
const char FUEL_TOPIC[] = "passport/sim/fuel";
const char ENGINE_TOPIC[] = "passport/sim/engine";

const int BOOT_BUTTON = 0;                 // The BOOT button is wired to pin 0.
const unsigned long WIFI_TIMEOUT = 20000;  // Give up on Wi-Fi after 20 seconds, then try again.

WiFiClient network;  // The connection to your home network.
MQTTClient mqtt;     // The connection to Home Assistant's "mail room".

bool engineRunning = true;     // The pretend engine starts as running.
bool buttonWasDown = false;
bool sendNow = true;           // Send the first reading straight away.
unsigned long lastAttempt = 0; // When we last tried to send, in milliseconds since power-on.

/** Joins the Wi-Fi if needed. Returns true once connected. */
bool connectWifi() {
  if (WiFi.status() == WL_CONNECTED) return true;

  Serial.println("Joining Wi-Fi...");
  WiFi.disconnect();
  WiFi.begin(WIFI_NAME, WIFI_PASSWORD);
  unsigned long started = millis();
  while (WiFi.status() != WL_CONNECTED) {
    if (millis() - started > WIFI_TIMEOUT) {
      Serial.println("Wi-Fi failed. Check the name and password, and that it is 2.4 GHz.");
      return false;
    }
    delay(250);
  }
  Serial.println("Wi-Fi connected.");
  return true;
}

/** Logs in to the MQTT broker if needed. Returns true once connected. */
bool connectMqtt() {
  if (mqtt.connected()) return true;

  Serial.println("Connecting to Home Assistant's MQTT broker...");
  if (mqtt.connect("passport-esp32", MQTT_USERNAME, MQTT_PASSWORD)) {
    Serial.println("MQTT connected.");
    return true;
  }
  // Return code 4 or 5 means the broker refused the login. 0 means it couldn't be reached.
  Serial.printf("MQTT failed (error %d, return code %d).\n", mqtt.lastError(), mqtt.returnCode());
  return false;
}

/** Sends one message. Returns true only if the broker confirms that it arrived. */
bool send(const char *topic, const String &value) {
  // false = "don't keep a copy", so an old reading can't reappear later.
  // 1     = "ask the broker to confirm".
  bool confirmed = mqtt.publish(topic, value, false, 1);
  Serial.printf("SIMULATED %s: %s (%s)\n", topic, value.c_str(), confirmed ? "sent" : "NOT CONFIRMED");
  return confirmed;
}

/** Sends both pretend readings. If anything fails, nothing is saved up to be sent late. */
void sendReadings() {
  if (!connectWifi() || !connectMqtt()) return;
  if (!send(FUEL_TOPIC, String(SIMULATED_FUEL, 1)) ||
      !send(ENGINE_TOPIC, engineRunning ? "ON" : "OFF")) {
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
  WiFi.persistent(false);  // Don't store a second copy of the Wi-Fi login on the board.
  WiFi.mode(WIFI_STA);     // Join a network, rather than create one.
  mqtt.begin(MQTT_HOST, MQTT_PORT, network);
  mqtt.setTimeout(5000);   // Wait up to 5 seconds for each answer from the broker.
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
