import unittest
from unittest.mock import patch

from bridge.bluetooth_obd import BluetoothOBD, exchange


class BluetoothTests(unittest.TestCase):
    def setUp(self):
        factory = patch("bridge.bluetooth_obd.socket.socket")
        self.sock = factory.start().return_value
        self.addCleanup(factory.stop)
        self.car = BluetoothOBD()
        self.addCleanup(self.car.close)

    def test_fragmented_replies_and_multiple_ecus(self):
        # Synthetic replies: only the second ECU advertises fuel level.
        self.sock.recv.side_effect = [
            b"ATI\rELM327 v1.5\r>", b"ATRV\r12.4V\r>",
            b"0100\rSEARCHING...\r41 00 00 10 00 01\r>",
            b"410C0000\r41 0C 00 00\r>",
            b"41 20 80 00 00 00\r41 20 00 02 00 00\r>",
            b"012F\r41 2", b"F 80\r", b">",
        ]
        self.assertEqual(self.car.connect(":".join(["00"] * 6)), ("12.4V", [0]))
        self.assertAlmostEqual(self.car.read_fuel(), 128 * 100 / 255)

    def test_distinct_rpm_replies_are_preserved_and_missing_is_not_zero(self):
        for reply, expected in (
            (b"41 0C 0B 2C\r41 0C 0B 24\r>", [713, 715]),
            (b"410C0B25\r>", [713.25]),
            (b"NO DATA\r>", []),
        ):
            with self.subTest(reply=reply):
                self.sock.recv.side_effect = [
                    b"ELM327>", b"12.6V>", b"410000100001>", reply, b"412000020000>",
                ]
                _, rpms = self.car.connect(":".join(["00"] * 6))
                self.assertEqual(rpms, expected)

    def test_unsupported_fuel_stops_before_query(self):
        self.sock.recv.side_effect = [
            b"ELM327>", b"12.6V>", b"410000100001>", b"410C0000>",
            b"412000010000>",
        ]
        with self.assertRaisesRegex(ValueError, "012F support"):
            self.car.connect(":".join(["00"] * 6))

    def test_missing_malformed_or_conflicting_fuel_is_not_empty(self):
        for reply in (b"NO DATA>", b"412F0>", b"41 0C 00 00>", b"412F00\r412FFF>"):
            with self.subTest(reply=reply):
                self.sock.recv.return_value = reply
                self.assertIsNone(self.car.read_fuel())
        self.sock.recv.return_value = b"41 2F 00\r>"
        self.assertEqual(self.car.read_fuel(), 0)

    def test_rpm_can_be_read_again_and_commands_stay_read_only(self):
        self.sock.recv.return_value = b"41 0C 0C 60\r41 0C 00 00\r>"
        self.assertEqual(self.car.read_rpms(), [0, 792])
        self.sock.sendall.assert_called_once_with(b"010C\r")
        self.sock.recv.return_value = b"NO DATA\r>"
        self.assertEqual(self.car.read_rpms(), [])
        with self.assertRaisesRegex(ValueError, "read-only"):
            exchange(self.sock, "04")  # Clears trouble codes, so it must be refused.

    def test_disconnect_before_prompt_discards_partial_reading(self):
        self.sock.recv.side_effect = [b"41 2F 00\r", b""]
        with self.assertRaises(ConnectionError):
            self.car.read_fuel()
