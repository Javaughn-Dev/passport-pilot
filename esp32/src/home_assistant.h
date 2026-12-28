/*
 * home_assistant.h: how the ESP32 sends readings to Home Assistant over your Wi-Fi.
 *
 * Both sending programs share this file:
 *   desk_test.cpp   sends pretend readings
 *   passport.cpp    sends the real car's readings
 *
 * MQTT is Home Assistant's "mail room". Each message goes to an address called a topic.
 */
#pragma once
#include <Arduino.h>
#include <MQTT.h>
#include <WiFi.h>

// Your Wi-Fi and MQTT logins. load-esp32.sh creates this private file. It never goes to GitHub.
#include "secrets.h"

const unsigned long WIFI_TIMEOUT = 20000;  // Give up on Wi-Fi after 20 seconds, then try again.

WiFiClient network;  // The connection to your home network.
MQTTClient mqtt;     // The connection to the mail room.
volatile int wifiProblem = 0;  // The Wi-Fi system's code for the latest failure. 0 = none.

/** Prepares the Wi-Fi and MQTT settings. Call this once, from setup(). */
void startNetwork() {
  WiFi.persistent(false);  // Don't store a second copy of the Wi-Fi login on the board.
  WiFi.mode(WIFI_STA);     // Join a network, rather than create one.
  // Look at every channel and pick the strongest signal, instead of the first one found.
  WiFi.setScanMethod(WIFI_ALL_CHANNEL_SCAN);
  WiFi.setSortMethod(WIFI_CONNECT_AP_BY_SIGNAL);
  WiFi.onEvent([](WiFiEvent_t, WiFiEventInfo_t info) {
    int code = info.wifi_sta_disconnected.reason;
    if (code != WIFI_REASON_ASSOC_LEAVE) wifiProblem = code;  // Ignore hanging up on purpose.
  }, ARDUINO_EVENT_WIFI_STA_DISCONNECTED);
  mqtt.begin(MQTT_HOST, MQTT_PORT, network);
  // Expect a sign of life every 60 seconds, and wait up to 5 seconds for each answer.
  mqtt.setOptions(60, true, 5000);
}

/** Explains why Wi-Fi failed, and how strong the signal is here. */
void explainWifiProblem() {
  int code = wifiProblem;
  WiFi.disconnect();
  // Ask for your network by name, so it answers even if its name is hidden.
  int found = WiFi.scanNetworks(false, true, false, 300, 0, WIFI_NAME);
  // Signal strength is a minus number. -50 is excellent, -70 is fine, and below -80 is too weak.
  for (int i = 0; i < found; i++) {
    Serial.printf("  Found your network on channel %d, signal %d.\n", (int)WiFi.channel(i), (int)WiFi.RSSI(i));
  }
  if (found < 0) Serial.println("  The search for your network didn't work.");
  if (found == 0) Serial.println("  Your network can't be found from here. It's out of range or off.");
  WiFi.scanDelete();
  bool password = code == WIFI_REASON_AUTH_FAIL || code == WIFI_REASON_4WAY_HANDSHAKE_TIMEOUT ||
                  code == WIFI_REASON_HANDSHAKE_TIMEOUT;
  Serial.printf("  Wi-Fi failed (code %d%s).\n", code,
                password ? ": probably the password, or a weak signal" : "");
}

/** Joins the Wi-Fi if needed. Returns true once connected. */
bool connectWifi() {
  if (WiFi.status() == WL_CONNECTED) return true;

  Serial.println("Joining Wi-Fi...");
  WiFi.disconnect();
  wifiProblem = 0;
  WiFi.begin(WIFI_NAME, WIFI_PASSWORD);
  unsigned long started = millis();
  while (WiFi.status() != WL_CONNECTED) {
    if (millis() - started > WIFI_TIMEOUT) {
      explainWifiProblem();
      return false;
    }
    delay(250);
  }
  Serial.printf("Wi-Fi connected, signal %d.\n", (int)WiFi.RSSI());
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
bool send(const char *label, const char *topic, const String &value) {
  // false = "don't keep a copy", so an old reading can't reappear later.
  // 1     = "ask the broker to confirm".
  bool confirmed = mqtt.publish(topic, value, false, 1);
  Serial.printf("%s %s: %s (%s)\n", label, topic, value.c_str(), confirmed ? "sent" : "NOT CONFIRMED");
  return confirmed;
}
