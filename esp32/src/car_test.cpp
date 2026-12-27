/*
 * car_test.cpp: checks that the ESP32 can read the car through the Panlong adapter.
 *
 * Every 30 seconds it connects over Bluetooth, asks for the fuel level and engine speed, shows
 * the answers on the laptop, and hangs up. It has no Wi-Fi code, so it can't send anything to
 * Home Assistant.
 *
 * USE IT PARKED OUTDOORS, with the parking brake on and the ignition ON.
 * To load it: bash load-esp32.sh car
 * To see its messages again later: bash load-esp32.sh watch
 */
#include <Arduino.h>
#include <BluetoothSerial.h>

#include "obd_answers.h"
#include "secrets.h"  // Your private settings, including the Panlong's Bluetooth address.

// ---- SAFE TO CHANGE ----
const unsigned long READ_EVERY = 30000;   // Time between readings, in milliseconds.
const unsigned long RETRY_AFTER = 10000;  // How soon to try again after a failure.

// ---- Change these only with help ----
const int PANLONG_CHANNEL = 1;  // The Bluetooth channel the Panlong answered on before.

// SAFETY: the only questions this program may ask. All of them just request information.
// Other commands can affect the car, so don't add any without checking what they do.
const char *const ALLOWED_QUESTIONS[] = {
    "ATI",   // Adapter: who are you?
    "ATRV",  // Adapter: what is the voltage?
    "0100",  // Car: which basic readings do you support?
    "0120",  // Car: which further readings do you support?
    "012F",  // Car: how full is the fuel tank?
    "010C",  // Car: how fast is the engine turning?
};

BluetoothSerial bluetooth;
uint8_t panlongAddress[6];
unsigned long nextReading = 0;
int attempts = 0, good = 0, failed = 0;
volatile bool pairingRefused = false;  // Set by the Bluetooth system, so it can change at any time.
bool useOtherPin = false;

/** Asks one question. Returns false if there wasn't a complete answer in time. */
bool ask(const char *question, std::string &reply, unsigned long timeout = 10000) {
  reply.clear();
  bool allowed = false;
  for (const char *item : ALLOWED_QUESTIONS) allowed = allowed || strcmp(item, question) == 0;
  if (!allowed) return false;

  while (bluetooth.available()) bluetooth.read();  // Throw away anything left from before.
  bluetooth.print(question);
  bluetooth.print("\r");  // Like pressing Enter.

  // The answer can arrive in pieces. The adapter sends ">" when it has finished.
  unsigned long started = millis();
  while (millis() - started < timeout && reply.size() < 4096) {
    while (bluetooth.available()) {
      char c = (char)bluetooth.read();
      if (c == '>') return true;
      reply += c;
    }
    if (!bluetooth.connected()) break;
    delay(5);
  }
  Serial.printf("  No complete answer to %s.\n", question);
  return false;
}

/** Connects to the Panlong. */
bool connectPanlong() {
  // We don't know yet which kind of pairing it wants from an ESP32, so take turns.
  bool paired = attempts % 2 == 1;
  bluetooth.setPin(useOtherPin ? "0000" : "1234");  // Only used if the adapter asks for a PIN.
  pairingRefused = false;
  Serial.printf("  Connecting to the Panlong (%s)...\n", paired ? "with pairing" : "without pairing");
  bool connected = bluetooth.connect(
      panlongAddress, PANLONG_CHANNEL,
      paired ? (ESP_SPP_SEC_ENCRYPT | ESP_SPP_SEC_AUTHENTICATE) : ESP_SPP_SEC_NONE);
  if (connected) {
    Serial.println("  Connected.");
    return true;
  }
  if (pairingRefused) {
    useOtherPin = !useOtherPin;
    Serial.println("  Pairing was refused. The other common PIN will be used next time.");
  } else {
    Serial.println("  No connection. Is the Panlong plugged in, and is anything else using it?");
  }
  return false;
}

/** Asks all the questions and shows the answers. Returns true if the fuel level was clear. */
bool readCar() {
  std::string reply;

  // First make sure this really is the adapter, and that the car is answering.
  if (!ask("ATI", reply)) return false;
  if (reply.find("ELM327") == std::string::npos) {
    Serial.println("  This doesn't look like the Panlong adapter.");
    return false;
  }
  if (!ask("ATRV", reply)) return false;
  // Print only the characters a voltage can contain, such as "12.4V".
  std::string voltage;
  for (char c : reply.substr(reply.find("ATRV") == std::string::npos ? 0 : reply.find("ATRV") + 4)) {
    if (isdigit((unsigned char)c) || c == '.' || c == 'V') voltage += c;
  }
  Serial.printf("  Adapter voltage: %s\n", voltage.empty() ? "unknown" : voltage.c_str());

  if (!ask("0100", reply, 20000)) return false;  // The first car question can take longer.
  if (findValues(reply, "0100", 4).empty()) {
    Serial.println("  The car didn't answer. Check that the ignition is ON.");
    return false;
  }
  if (!ask("0120", reply)) return false;
  if (!fuelIsSupported(reply)) {
    Serial.println("  The car didn't confirm that it reports the fuel level.");
    return false;
  }

  if (!ask("012F", reply)) return false;
  float fuel = 0;
  bool fuelIsClear = readFuel(reply, fuel);

  if (!ask("010C", reply)) return false;
  std::set<uint32_t> speeds = findValues(reply, "010C", 2);

  if (fuelIsClear) {
    Serial.printf("  LIVE fuel:   %.1f%%\n", fuel);
  } else {
    Serial.println("  LIVE fuel:   unknown (no single clear answer)");
  }
  Serial.printf("  LIVE engine: %s", engineStatus(speeds));
  // The car sends engine speed multiplied by 4, so divide it back to get RPM.
  for (uint32_t speed : speeds) Serial.printf("  [%.0f RPM]", speed / 4.0);
  Serial.println();
  return fuelIsClear;
}

void setup() {
  Serial.begin(115200);  // Lets the board print messages to the laptop over USB.
  Serial.println("\nPassport Pilot ESP32: CAR TEST. Read-only. Nothing is sent to Home Assistant.");

  // Turn the address from text, such as 00:11:22:33:44:55, into six numbers.
  if (sscanf(PANLONG_ADDRESS, "%hhx:%hhx:%hhx:%hhx:%hhx:%hhx", &panlongAddress[0], &panlongAddress[1],
             &panlongAddress[2], &panlongAddress[3], &panlongAddress[4], &panlongAddress[5]) != 6) {
    Serial.println("The Panlong's address is missing. Run: bash load-esp32.sh car");
    while (true) delay(1000);  // Stop here.
  }

  bluetooth.onAuthComplete([](boolean success) { pairingRefused = !success; });
  // true = the ESP32 makes the call, rather than waiting to be called.
  if (!bluetooth.begin("Passport Pilot", true) || !bluetooth.isReady(true, 5000)) {
    Serial.println("Bluetooth didn't start. Unplug the board and plug it in again.");
    while (true) delay(1000);
  }
  // Hide from other devices. We only ever connect outwards.
  esp_bt_gap_set_scan_mode(ESP_BT_NON_CONNECTABLE, ESP_BT_NON_DISCOVERABLE);
}

void loop() {
  if ((long)(millis() - nextReading) < 0) {  // Not time yet.
    delay(50);
    return;
  }
  unsigned long started = millis();
  attempts++;
  Serial.printf("\nReading %d\n", attempts);

  // The Panlong drops idle connections, so connect afresh each time and hang up afterwards.
  bool worked = connectPanlong() && readCar();
  bluetooth.disconnect();

  worked ? good++ : failed++;
  Serial.printf("  %s after %.1f seconds. So far: %d good, %d failed.\n", worked ? "Done" : "FAILED",
                (millis() - started) / 1000.0, good, failed);
  nextReading = worked ? started + READ_EVERY : millis() + RETRY_AFTER;
}
