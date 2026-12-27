/*
 * obd_answers.h: turns the car's coded answers into fuel and engine readings.
 *
 * It follows the same rules as bridge/bluetooth_obd.py, and is kept apart from the Bluetooth
 * code so it can be tested on the laptop. If you change it, run the tests:
 *   python -m unittest discover -s tests -v
 *
 * The most important rule: a missing or unclear answer is "unknown". It is never 0% or Off.
 */
#pragma once
#include <cctype>
#include <cstdint>
#include <cstdlib>
#include <set>
#include <string>

/**
 * Finds every valid answer to a question. More than one of the car's computers can reply.
 *
 * A good answer repeats the question with 41 in place of 01, so "012F" is answered "41 2F 49".
 * The rest is the value in base 16 (hexadecimal), two characters for each byte.
 * Anything else, such as "NO DATA" or a cut-off line, is ignored.
 */
inline std::set<uint32_t> findValues(const std::string &reply, const std::string &question, size_t bytes) {
  const std::string start = "41" + question.substr(2);
  std::set<uint32_t> values;
  std::string line;
  for (char c : reply + "\r") {  // The extra "\r" (end of line) makes sure the last line is checked.
    if (c == '>') c = '\r';      // The adapter sends ">" when it has finished.
    if (c != '\r' && c != '\n') {
      if (!isspace((unsigned char)c)) line += (char)toupper((unsigned char)c);
      continue;
    }
    if (line.size() == start.size() + bytes * 2 && line.compare(0, start.size(), start) == 0 &&
        line.find_first_not_of("0123456789ABCDEF") == std::string::npos) {
      values.insert((uint32_t)strtoul(line.c_str() + start.size(), nullptr, 16));
    }
    line.clear();
  }
  return values;
}

/** True if any of the car's computers says it can report the fuel level. */
inline bool fuelIsSupported(const std::string &reply) {
  // The answer to "0120" is a row of 32 yes/no switches for readings 21 to 40. Fuel is 2F.
  for (uint32_t switches : findValues(reply, "0120", 4)) {
    if (switches & (1UL << (0x40 - 0x2F))) return true;
  }
  return false;
}

/** Reads the fuel percentage. Returns false if there wasn't exactly one clear value. */
inline bool readFuel(const std::string &reply, float &percent) {
  std::set<uint32_t> values = findValues(reply, "012F", 1);
  if (values.size() != 1) return false;
  percent = *values.begin() * 100.0f / 255.0f;  // The car sends 0 to 255 instead of 0 to 100.
  return true;
}

/** Turns the engine speed answers into "Running", "Off" or "unknown". */
inline const char *engineStatus(const std::set<uint32_t> &speeds) {
  if (speeds.empty()) return "unknown";      // No answer doesn't prove the engine is off.
  if (speeds.count(0) == 0) return "Running";  // Every computer reports some speed.
  if (speeds.size() == 1) return "Off";        // Every computer reports zero.
  return "unknown";                            // They disagree, for example just as it starts.
}
