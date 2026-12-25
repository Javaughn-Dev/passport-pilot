"""Read-only ELM327 queries over a paired Bluetooth Classic serial channel."""
import re
import socket
import time


def exchange(sock, command, timeout=10):
    if command not in {"ATI", "ATRV", "0100", "010C", "0120", "012F"}:
        raise ValueError("Not a supported read-only request")
    sock.settimeout(timeout)
    sock.sendall((command + "\r").encode("ascii"))
    deadline = time.monotonic() + timeout
    data = bytearray()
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
    prefix = "41" + request[2:]
    values = set()
    for line in reply.upper().splitlines():
        line = "".join(line.split())
        if re.fullmatch(prefix + r"[0-9A-F]{%d}" % (size * 2), line):
            values.add(int(line[4:], 16))
    return values


class BluetoothOBD:
    def __init__(self):
        self.sock = socket.socket(socket.AF_BLUETOOTH, socket.SOCK_STREAM,
                                  socket.BTPROTO_RFCOMM)

    def connect(self, address):
        if not re.fullmatch(r"(?:[0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}", address):
            raise ValueError("Invalid OBD_BLUETOOTH_ADDRESS")
        self.sock.settimeout(10)
        self.sock.connect((address, 1))
        if b"ELM327" not in exchange(self.sock, "ATI").upper():
            raise ValueError("ELM327 identity not confirmed")
        voltage = re.search(rb"\b\d{1,2}(?:\.\d+)?V\b", exchange(self.sock, "ATRV"))
        if not pid_values(self.sock, "0100", 4, timeout=20):
            raise ValueError("No ECU reply; check that ignition is ON")
        speeds = pid_values(self.sock, "010C", 2)
        masks = pid_values(self.sock, "0120", 4)
        # PID 21 is the highest bit of the 21–40 support mask, PID 40 the lowest.
        if not any(mask & (1 << (0x40 - 0x2F)) for mask in masks):
            raise ValueError("Fuel PID 012F support not confirmed")
        # Controllers can sample a changing engine speed at slightly different times.
        rpms = [raw / 4 for raw in sorted(speeds)]
        volts = voltage.group().decode("ascii") if voltage else None
        return volts, rpms

    def read_fuel(self):
        values = pid_values(self.sock, "012F", 1)
        return values.pop() * 100 / 255 if len(values) == 1 else None

    def close(self):
        self.sock.close()
