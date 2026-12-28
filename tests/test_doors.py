"""Offline checks for the door and lock code. Nothing here contacts the car or Home Assistant."""
import contextlib
import io
import json
import unittest
from unittest.mock import patch

from bridge import listen_doors
from bridge.car_messages import DOOR_BITS, checksum_ok, find_switches, parse_line, read_doors, read_lock_code
from bridge.simulate_doors import body_message, sensor_settings


def message(can_id, **changes):
    """Build a pretend 8-byte message with a correct check digit. b4=0x20 sets byte 4."""
    data = bytearray(8)
    for name, value in changes.items():
        data[int(name[1:])] = value
    for digit in range(16):
        data[7] = data[7] & 0xF0 | digit
        if checksum_ok(can_id, bytes(data)):
            return bytes(data)
    raise AssertionError("no check digit fits")


class PretendAdapter:
    """Behaves like the Panlong's chip. "heard" is what each filter lets through."""

    def __init__(self, heard, full=False):
        self.heard, self.full = heard, full
        self.filter, self.protocol = None, "ATTP6"
        self.sent, self.replies, self.monitoring = [], [], False

    def settimeout(self, seconds):
        pass

    def sendall(self, data):
        self.sent.append(data)
        if self.monitoring:
            self.monitoring = False
            self.replies = [b"STOPPED\r\r>"]
            return
        command = data.decode().strip()
        if command == "ATMA":
            self.monitoring = True
            if self.protocol == "ATTP6":
                for can_id, payload in self.heard():
                    if self.filter in (None, can_id):
                        line = f"{can_id:03X}{payload.hex().upper()}\r".encode()
                        self.replies += [line[:2], line[2:]]  # Arrives in pieces.
            if self.full:
                self.monitoring = False
                self.replies.append(b"BUFFER FULL\r\r>")
        elif command:
            if command.startswith("ATCRA"):
                self.filter = int(command[5:], 16) if command[5:] else None
            if command.startswith("ATTP"):
                self.protocol = command
            self.replies.append(b"OK\r\r>")

    def recv(self, size):
        if self.replies:
            return self.replies.pop(0)
        raise TimeoutError


class DoorTests(unittest.TestCase):
    def test_check_digit_matches_the_published_method(self):
        # Worked by hand: 4+0+5 + 2+0 = 11, and (8 - 11) & 15 = 13 = D.
        self.assertTrue(checksum_ok(0x405, bytes.fromhex("000000002000000D")))
        self.assertFalse(checksum_ok(0x405, bytes.fromhex("000000002000000C")))

    def test_each_part_has_its_own_bit(self):
        self.assertEqual(set(read_doors(0x405, message(0x405)).values()), {False})
        for name, (byte, bit) in DOOR_BITS.items():
            doors = read_doors(0x405, message(0x405, **{f"b{byte}": 1 << bit}))
            self.assertEqual([n for n, is_open in doors.items() if is_open], [name])

    def test_unclear_messages_are_never_closed(self):
        good = message(0x405)
        for can_id, data in ((0x406, good), (0x405, good[:7]), (0x405, good[:7] + b"\0"), (0x405, b"")):
            self.assertIsNone(read_doors(can_id, data))
        self.assertIsNone(read_lock_code(0x309, bytes(8)))
        self.assertEqual(read_lock_code(0x309, message(0x309, b6=0x80)), 2)

    def test_only_whole_lines_are_read(self):
        self.assertEqual(parse_line("405 00 20"), (0x405, b"\x00\x20"))
        for line in ("BUFFER FULL", "STOPPED", "405", "40500 2", "NO DATA", "405" + "00" * 9):
            self.assertIsNone(parse_line(line), line)

    def test_lock_search_ignores_counters_and_coincidences(self):
        def recording(locked, count):
            return {0x100: [bytes([0x04 if locked else 0, n]) for n in range(count, count + 5)],
                    0x200: [bytes([count & 1]), bytes([~count & 1])],  # Changes by itself.
                    0x300: [b"\x01"]}                                   # Never changes.
        rounds = [recording(n % 2 == 0, n * 5) for n in range(4)]
        self.assertEqual(find_switches(rounds), [(0x100, 0, 2, 1)])
        rounds[3][0x100] = []  # Missing data proves nothing.
        self.assertEqual(find_switches(rounds), [])

    def listen(self, heard, **options):
        adapter = PretendAdapter(heard, **options)
        return adapter, listen_doors.Listener(adapter)

    def test_listener_reports_doors_and_sends_only_listening_commands(self):
        steps = [message(0x405), message(0x405, b4=0x20), message(0x405)]
        adapter, listener = self.listen(lambda: [(0x405, d) for d in steps] + [(0x100, b"\0")])
        with contextlib.redirect_stdout(io.StringIO()) as output:
            self.assertEqual(listen_doors.watch_doors(listener, 0.05), ["driver_door"])
        self.assertIn("Driver door: OPEN", output.getvalue())
        self.assertEqual(adapter.sent, [b"ATCRA405\r", b"ATMA\r", b" "])

    def test_full_buffer_starts_again_without_a_stop_key(self):
        adapter, listener = self.listen(lambda: [(0x405, message(0x405))], full=True)
        self.assertGreater(len(list(listener.listen(0.05))), 1)
        self.assertGreater(adapter.sent.count(b"ATMA\r"), 1)
        self.assertNotIn(b" ", adapter.sent[:-1])  # Only the very last message may be the stop key.

    def test_a_silent_port_is_reported_as_silent(self):
        _, listener = self.listen(lambda: [])
        with patch.object(listen_doors, "SURVEY_SECONDS", 0.02), contextlib.redirect_stdout(io.StringIO()) as output:
            self.assertEqual(listen_doors.survey(listener), (set(), 0))
            self.assertEqual(listen_doors.watch_doors(listener, 0.02), [])
        self.assertIn("never heard", output.getvalue())

    def test_lock_is_found_through_the_adapter(self):
        state = {"locked": False}
        _, listener = self.listen(lambda: [(0x222, b"\x10" if state["locked"] else b"\x00"), (0x100, b"\x07")])

        def press(prompt):
            state["locked"] = "UNLOCK" not in prompt
        with patch.object(listen_doors, "SAMPLE_SECONDS", 0.01), contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(listen_doors.find_lock(listener, {0x100, 0x222}, press), [(0x222, 0, 4, 1)])

    def test_commands_that_could_reach_the_car_are_refused(self):
        adapter, listener = self.listen(lambda: [])
        for command in ("ATSH7E0", "04", "ATCSM0", "ATMA", "ATCRA405\r04", "ATCRA999", "0100"):
            with self.assertRaises(ValueError):
                listener.setting(command)
        self.assertEqual(adapter.sent, [])


class SensorTests(unittest.TestCase):
    def test_live_and_simulated_sensors_never_share_anything(self):
        live, simulated = sensor_settings(False), sensor_settings(True)
        self.assertEqual((len(live), len(simulated)), (6, 6))
        self.assertFalse(set(live) & set(simulated))
        for key, topic in (("unique_id", None), ("default_entity_id", None), ("state_topic", "passport/body")):
            a, b = ({s[key] for s in group.values()} for group in (live, simulated))
            self.assertFalse(a & b)
            if topic:
                self.assertEqual((a, b), ({topic}, {"passport/sim/body"}))
        self.assertIn("binary_sensor.passport_simulated_driver_door",
                      {s["default_entity_id"] for s in simulated.values()})

    def test_locked_follows_home_assistants_rule(self):
        self.assertEqual(json.loads(body_message(set(), True))["lock"], "OFF")
        self.assertEqual(json.loads(body_message({"tailgate"}, False)),
                         {**dict.fromkeys(DOOR_BITS, "OFF"), "tailgate": "ON", "lock": "ON"})


if __name__ == "__main__":
    unittest.main()
