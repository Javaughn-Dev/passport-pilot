"""Decode the messages the car's computers send each other (doors, tailgate, lock).

PLAIN-ENGLISH GUIDE
The car's computers constantly send short messages on a shared wire, called the CAN bus. Each has
an ID, which says what it is about, and up to 8 bytes of data. One byte is 8 on/off switches (bits).

This file only turns received messages into words. It can't send anything.

WHERE THE POSITIONS COME FROM
The open-source openpilot project publishes them for the 2019-25 Passport:
  https://github.com/commaai/opendbc  (opendbc/dbc/generator/honda/_honda_common.dbc, MIT license)
They are NOT yet confirmed on this car. The lock position especially is only a candidate.
"""
import re

DOORS_ID = 0x405
LOCK_ID = 0x309

# Part of the car: (byte number, bit number) inside message 405. A bit of 1 means open.
DOOR_BITS = {
    "driver_door": (4, 5),
    "passenger_door": (4, 6),
    "rear_left_door": (4, 7),
    "rear_right_door": (5, 0),
    "tailgate": (5, 1),
}


def checksum_ok(can_id, data):
    """Honda ends these messages with a check digit. A wrong one means a damaged message."""
    if not data:
        return False
    digits = [int(digit, 16) for digit in f"{can_id:x}{data.hex()}"]
    extra = 3 if can_id > 0x7FF else 0
    return (8 - sum(digits[:-1]) + extra) & 0xF == digits[-1]


def read_doors(can_id, data):
    """Return {"driver_door": True, ...} where True is open, or None if this isn't a clear answer."""
    if can_id != DOORS_ID or len(data) != 8 or not checksum_ok(can_id, data):
        return None
    return {name: bool(data[byte] >> bit & 1) for name, (byte, bit) in DOOR_BITS.items()}


def read_lock_code(can_id, data):
    """Return the raw 0-3 lock code, or None. What each number means isn't known yet."""
    if can_id != LOCK_ID or len(data) != 8 or not checksum_ok(can_id, data):
        return None
    return data[6] >> 6


def parse_line(line, id_digits=3):
    """Turn one line from the adapter, such as "4050000000020000000", into (ID, data) or None."""
    line = "".join(line.split()).upper()
    if not re.fullmatch(r"[0-9A-F]{%d}(?:[0-9A-F]{2}){1,8}" % id_digits, line):
        return None
    return int(line[:id_digits], 16), bytes.fromhex(line[id_digits:])


def bits(data):
    """All 64 bits of a message as one number, so that messages are easy to compare."""
    return int.from_bytes(data.ljust(8, b"\0"), "big")


def find_switches(rounds):
    """Find bits that followed a switch, such as the door lock.

    "rounds" is a list of recordings taken in turn: locked, unlocked, locked, unlocked...
    Each is {ID: [data, data, ...]}. Returns [(ID, byte, bit, value when locked)].
    A bit counts only if it stayed still within every round and flipped between all of them.
    """
    found = []
    if len(rounds) < 2:
        return found
    for can_id in sorted(set.intersection(*(set(r) for r in rounds))):
        if not all(r[can_id] for r in rounds):
            continue
        first = [bits(r[can_id][0]) for r in rounds]
        moving = 0
        for start, recording in zip(first, rounds):
            for data in recording[can_id]:
                moving |= start ^ bits(data)
        size = min(len(data) for r in rounds for data in r[can_id])
        for byte in range(size):
            for bit in range(8):
                place = (7 - byte) * 8 + bit
                values = [value >> place & 1 for value in first]
                flips = all(a != b for a, b in zip(values, values[1:]))
                if flips and not moving >> place & 1:
                    found.append((can_id, byte, bit, values[0]))
    return found
