/*
 * home_assistant.h: how the ESP32 sends readings to Home Assistant over your Wi-Fi.
 *
 * Both sending programs share this file:
 *   desk_test.cpp   sends pretend readings
 *   passport.cpp    sends the real car's readings
 *
 * MQTT is Home Assistant's "mail room". Each message goes to an address called a topic.
 *
 * At home it uses your Wi-Fi. Anywhere else it can use a phone hotspot. The hotspot isn't part of
 * your home network, so readings then travel through WireGuard: an encrypted tunnel to your house.
 */
#pragma once
#include <Arduino.h>
#include <MQTT.h>
#include <WiFi.h>
#include <time.h>

// Your Wi-Fi and MQTT logins. load-esp32.sh creates this private file. It never goes to GitHub.
#include "secrets.h"
#include "tunnel.h"  // The encrypted tunnel, for when we are away from home.

const unsigned long WIFI_TIMEOUT = 20000;    // Give up on Wi-Fi after 20 seconds, then try again.
const unsigned long TUNNEL_TIMEOUT = 20000;  // How long to wait for your house to answer.

WiFiClient network;  // The connection to your home network.
MQTTClient mqtt;     // The connection to the mail room.
volatile int wifiProblem = 0;  // The Wi-Fi system's code for the latest failure. 0 = none.

/** A Wi-Fi network we may join. */
struct Network {
  const char *label;     // What to call it in messages.
  const char *name;
  const char *password;
  bool needsTunnel;      // True when it isn't your home network.
};
const Network NETWORKS[] = {
#ifndef HOTSPOT_ONLY
    {"home Wi-Fi", WIFI_NAME, WIFI_PASSWORD, false},
#endif
#ifdef HOTSPOT_NAME
    {"hotspot", HOTSPOT_NAME, HOTSPOT_PASSWORD, true},
#endif
};
const int NETWORK_COUNT = sizeof(NETWORKS) / sizeof(NETWORKS[0]);
int current = 0;  // Which one worked last. It is tried first next time.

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
void explainWifiProblem(const Network &wanted) {
  int code = wifiProblem;
  WiFi.disconnect();
  // Ask for your network by name, so it answers even if its name is hidden.
  int found = WiFi.scanNetworks(false, true, false, 300, 0, wanted.name);
  // Signal strength is a minus number. -50 is excellent, -70 is fine, and below -80 is too weak.
  for (int i = 0; i < found; i++) {
    Serial.printf("  Found it on channel %d, signal %d.\n", (int)WiFi.channel(i), (int)WiFi.RSSI(i));
  }
  if (found < 0) Serial.println("  The search for it didn't work.");
  if (found == 0) Serial.println("  It can't be found from here. It's out of range or off.");
  WiFi.scanDelete();
  bool password = code == WIFI_REASON_AUTH_FAIL || code == WIFI_REASON_4WAY_HANDSHAKE_TIMEOUT ||
                  code == WIFI_REASON_HANDSHAKE_TIMEOUT;
  Serial.printf("  Wi-Fi failed (code %d%s).\n", code,
                password ? ": probably the password, or a weak signal" : "");
}

/** Opens the encrypted tunnel to your house. */
bool openTunnel() {
#ifdef WG_ENDPOINT
  if (tunnelOpen) return true;
  // WireGuard refuses devices whose clock is wrong, so get the time from the internet first.
  if (time(nullptr) < 1700000000) {
    configTime(0, 0, "pool.ntp.org", "time.cloudflare.com");
    unsigned long started = millis();
    while (time(nullptr) < 1700000000) {
      if (millis() - started > 15000) {
        Serial.println("  Couldn't get the time from the internet. Does the hotspot have data?");
        return false;
      }
      delay(100);
    }
  }
  Serial.println("Opening the encrypted tunnel...");
  TunnelSettings settings;
  settings.port = WG_PORT;
  settings.privateKey = WG_PRIVATE_KEY;
  settings.serverKey = WG_SERVER_KEY;
  if (!WiFi.hostByName(WG_ENDPOINT, settings.house)) {
    Serial.println("  Couldn't look up your house's address on the internet.");
    return false;
  }
  if (!settings.address.fromString(WG_ADDRESS) || !startTunnel(settings)) {
    Serial.println("  The encrypted tunnel didn't start.");
    return false;
  }
  unsigned long started = millis();
  while (!tunnelConnected()) {
    if (millis() - started > TUNNEL_TIMEOUT) {
      Serial.println("  Your house didn't answer. Check the ESP32's peer in OPNsense.");
      closeTunnel();
      return false;
    }
    delay(50);
  }
  Serial.printf("Encrypted tunnel connected after %.1f seconds.\n", (millis() - started) / 1000.0);
  return true;
#else
  return false;
#endif
}

/** Joins one network. Returns true once connected. */
bool joinNetwork(const Network &wanted) {
  Serial.printf("Joining the %s...\n", wanted.label);
  WiFi.disconnect();
  wifiProblem = 0;
  WiFi.begin(wanted.name, wanted.password);
  unsigned long started = millis();
  while (WiFi.status() != WL_CONNECTED) {
    // If it isn't here and there is another one to try, don't wait.
    bool moveOn = NETWORK_COUNT > 1 && wifiProblem == WIFI_REASON_NO_AP_FOUND;
    if (moveOn) {
      Serial.println("  Not found here.");
      return false;
    }
    if (millis() - started > WIFI_TIMEOUT) {
      explainWifiProblem(wanted);
      return false;
    }
    delay(250);
  }
  Serial.printf("Wi-Fi connected, signal %d.\n", (int)WiFi.RSSI());
  return true;
}

/** Gets online if needed. Returns true once Home Assistant should be reachable. */
bool connectWifi() {
  if (WiFi.status() != WL_CONNECTED) {
    closeTunnel();
    int first = current;
    bool joined = false;
    for (int i = 0; i < NETWORK_COUNT && !joined; i++) {
      current = (first + i) % NETWORK_COUNT;
      joined = joinNetwork(NETWORKS[current]);
    }
    if (!joined) return false;
  }
  // SAFETY: away from home, never log in to MQTT without the tunnel. The login would be readable.
  return !NETWORKS[current].needsTunnel || openTunnel();
}

/** Logs in to the MQTT broker if needed. Returns true once connected. */
bool connectMqtt() {
  if (mqtt.connected()) return true;

  Serial.println("Connecting to Home Assistant's MQTT broker...");
  // Mobile data is less dependable than home Wi-Fi, so allow more tries through the tunnel.
  for (int tries = tunnelOpen ? 3 : 1; tries > 0; tries--) {
    if (mqtt.connect("passport-esp32", MQTT_USERNAME, MQTT_PASSWORD)) {
      Serial.println("MQTT connected.");
      return true;
    }
    delay(500);
  }
  // Return code 4 or 5 means the broker refused the login. 0 means it couldn't be reached.
  Serial.printf("MQTT failed (error %d, return code %d).\n", mqtt.lastError(), mqtt.returnCode());
  return false;
}

/** Hangs up and switches Wi-Fi off, which leaves the radio free for Bluetooth. */
void stopNetwork() {
  mqtt.disconnect();
  network.stop();
  closeTunnel();
  WiFi.disconnect(true);  // true = switch the Wi-Fi radio off too.
}

/** Sends one message. Returns true only if the broker confirms that it arrived. */
bool send(const char *label, const char *topic, const String &value) {
  // false = "don't keep a copy", so an old reading can't reappear later.
  // 1     = "ask the broker to confirm".
  bool confirmed = mqtt.publish(topic, value, false, 1);
  Serial.printf("%s %s: %s (%s)\n", label, topic, value.c_str(), confirmed ? "sent" : "NOT CONFIRMED");
  return confirmed;
}
