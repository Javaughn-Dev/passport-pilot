"""Check that the ESP32 understands the car's answers exactly as the Python bridge does."""
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import Mock

from bridge.bluetooth_obd import pid_values
from bridge.fuel_bridge import engine_state

PROJECT = Path(__file__).resolve().parents[1]

# A tiny laptop program around the ESP32's own code. It reads one reply and prints the results.
PROGRAM = r"""
#include "obd_answers.h"
#include <cstdio>
#include <iterator>
#include <iostream>
int main() {
  std::string reply((std::istreambuf_iterator<char>(std::cin)), std::istreambuf_iterator<char>());
  float fuel = 0;
  if (readFuel(reply, fuel)) printf("%.1f ", fuel); else printf("unknown ");
  printf("%s %s", engineStatus(findValues(reply, "010C", 2)), fuelIsSupported(reply) ? "yes" : "no");
}
"""


@unittest.skipUnless(shutil.which("g++"), "needs the g++ compiler")
class Esp32AnswerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        folder = tempfile.TemporaryDirectory()
        cls.addClassCleanup(folder.cleanup)
        source, cls.program = Path(folder.name) / "check.cpp", Path(folder.name) / "check"
        source.write_text(PROGRAM)
        subprocess.run(["g++", "-std=c++11", "-Wall", "-Werror", "-I", PROJECT / "esp32/src",
                        source, "-o", cls.program], check=True)

    def test_same_results_as_the_bridge(self):
        words = {"ON": "Running", "OFF": "Off", "unknown": "unknown"}
        for reply, expected in (
            # Fuel. Unclear answers must never become 0%.
            (b"012F\r41 2F 49 \r\r>", "28.6 unknown no"),
            (b"412F49\r412F49\r>", "28.6 unknown no"),
            (b"41 2F 00\r>", "0.0 unknown no"),
            (b"41 2f ff\r>", "100.0 unknown no"),
            (b"412F00\r412FFF\r>", "unknown unknown no"),
            (b"41 2F 0\r>", "unknown unknown no"),
            (b"41 2F 49 00\r>", "unknown unknown no"),
            (b"41 2F XX\r>", "unknown unknown no"),
            (b"NO DATA\r>", "unknown unknown no"),
            (b">", "unknown unknown no"),
            # Engine. "Off" needs every computer to say zero.
            (b"41 0C 0B 2C\r41 0C 0B 24\r>", "unknown Running no"),
            (b"010C\r410C0000\r410C0000\r>", "unknown Off no"),
            (b"41 0C 0C 60\r41 0C 00 00\r>", "unknown unknown no"),
            (b"SEARCHING...\rUNABLE TO CONNECT\r>", "unknown unknown no"),
            # Fuel support. Only one of the two computers needs to offer it.
            (b"41 20 80 00 00 00\r41 20 00 02 00 00\r>", "unknown unknown yes"),
            (b"412000010000\r>", "unknown unknown no"),
        ):
            with self.subTest(reply=reply):
                result = subprocess.run([self.program], input=reply, capture_output=True, check=True)
                self.assertEqual(result.stdout.decode(), expected)

                # Give the bridge the same reply and make sure it agrees.
                def bridge(question, size):
                    return pid_values(Mock(recv=Mock(return_value=reply)), question, size)
                fuel, speeds = bridge("012F", 1), bridge("010C", 2)
                support = any(mask & (1 << 17) for mask in bridge("0120", 4))
                self.assertEqual(expected, " ".join((
                    f"{fuel.pop() * 100 / 255:.1f}" if len(fuel) == 1 else "unknown",
                    words[engine_state(sorted(speeds))], "yes" if support else "no")))
