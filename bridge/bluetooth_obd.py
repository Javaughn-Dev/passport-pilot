"""Read-only ELM327 queries over a paired Bluetooth Classic serial channel.

PLAIN-ENGLISH GUIDE
The Panlong adapter plugs into the car and understands short text commands over Bluetooth.
We send a question such as "012F" (how full is the tank?) and it sends back the car's answer.

The questions used here:
  ATI   who are you?              0100  which basic readings do you support?
  ATRV  what is the voltage?      0120  which further readings do you support?
  010C  how fast is the engine?   012F  how full is the fuel tank?

Every one of them only asks for information. None can change anything in the car.
"""
import re
import socket
import time


def exchange(sock, command, timeout=10):
    """Send one question and return the adapter's complete reply."""
    # SAFETY: refuse anything that isn't on this list of harmless questions. Do not extend it
    # without checking what a command does, because other commands can affect the car.
    if command not in {"ATI", "ATRV", "0100", "010C", "0120", "012F"}:
        raise ValueError("Not a supported read-only request")
    sock.settimeout(timeout)
    sock.sendall((command + "\r").encode("ascii"))
    deadline = time.monotonic() + timeout
    data = bytearray()
    # The reply can arrive in pieces. The adapter sends ">" when it has finished.
    while b">" not in data:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError("No complete adapter reply")
        sock.settimeout(remaining)
        chunk = sock.recv(512)
        if not chunk:
            raise ConnectionError("Adapter disconnected before the prompt")
        data.extend(chunk)
        if len(data) > 4096:
            raise ValueError("Unexpectedly long adapter reply")
    return bytes(data)


def pid_values(sock, request, size, timeout=10):
    # Several ECUs can answer one request. Ignore echoes and status lines.
    reply = exchange(sock, request, timeout).split(b">", 1)[0].decode("ascii")
    # A good answer repeats the question with 41 in place of 01: "012F" is answered "412F..".
    prefix = "41" + request[2:]
    values = set()
    for line in reply.upper().splitlines():
        line = "".join(line.split())
        if re.fullmatch(prefix + r"[0-9A-F]{%d}" % (size * 2), line):
            values.add(int(line[4:], 16))  # The car answers in base 16 (hexadecimal).
    return values


class BluetoothOBD:
    """One Bluetooth connection to the car."""

    def __init__(self):
        self.sock = socket.socket(socket.AF_BLUETOOTH, socket.SOCK_STREAM,
                                  socket.BTPROTO_RFCOMM)

    def connect(self, address):
        """Connect, check it really is our adapter and car, and return the voltage and RPMs."""
        if not re.fullmatch(r"(?:[0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}", address):
            raise ValueError("Invalid OBD_BLUETOOTH_ADDRESS")
        self.sock.settimeout(10)
        self.sock.connect((address, 1))
        if b"ELM327" not in exchange(self.sock, "ATI").upper():
            raise ValueError("ELM327 identity not confirmed")
        voltage = re.search(rb"\b\d{1,2}(?:\.\d+)?V\b", exchange(self.sock, "ATRV"))
        if not pid_values(self.sock, "0100", 4, timeout=20):
            raise ValueError("No ECU reply; check that ignition is ON")
        rpms = self.read_rpms()
        masks = pid_values(self.sock, "0120", 4)
        # PID 21 is the highest bit of the 21–40 support mask, PID 40 the lowest.
        if not any(mask & (1 << (0x40 - 0x2F)) for mask in masks):
            raise ValueError("Fuel PID 012F support not confirmed")
        volts = voltage.group().decode("ascii") if voltage else None
        return volts, rpms

    def read_rpms(self):
        """Return every engine speed reported, or an empty list if there was no valid answer."""
        # Two computers in the car can answer, at slightly different moments, so the numbers
        # may differ a little. The car sends RPM multiplied by 4, so divide it back.
        return [raw / 4 for raw in sorted(pid_values(self.sock, "010C", 2))]

    def read_fuel(self):
        """Return the fuel percentage, or None if there wasn't one clear answer."""
        # The car sends 0 to 255 instead of 0 to 100, so convert it to a percentage.
        values = pid_values(self.sock, "012F", 1)
        return values.pop() * 100 / 255 if len(values) == 1 else None

    def close(self):
        """Hang up the Bluetooth connection."""
        self.sock.close()
