"""Listen for door and lock messages through the Panlong. Shows them here; sends them nowhere.

PLAIN-ENGLISH GUIDE
Start it with: bash listen-doors.sh   (parked outdoors, ignition on, laptop beside the car)

  Step 1  Which messages can be heard at the diagnostic port? Possibly none: this car has a
          "gateway" computer that may keep them private. Finding that out is the point of the test.
  Step 2  You open and close each door. It shows whether the known door message changes.
  Step 3  You lock and unlock. It searches everything it can hear for a bit that follows the lock.

One standard question (0100) checks that the car is awake. Everything after that is listening.
All messages are saved in local/, which never goes to GitHub.
"""
from datetime import datetime
import os
from pathlib import Path
import re
import time

if __package__:
    from .bluetooth_obd import BluetoothOBD, exchange, pid_values
    from .car_messages import DOORS_ID, LOCK_ID, find_switches, parse_line, read_doors, read_lock_code
else:
    from bluetooth_obd import BluetoothOBD, exchange, pid_values
    from car_messages import DOORS_ID, LOCK_ID, find_switches, parse_line, read_doors, read_lock_code

# ---- SAFE TO CHANGE ----
DOOR_SECONDS = 90    # How long you have to open and close the doors.
SURVEY_SECONDS = 6   # How long to listen for every kind of message.
LOCK_ROUNDS = 4      # Locked, unlocked, locked, unlocked. More rounds give fewer false matches.
SAMPLE_SECONDS = 0.7  # How long to listen to each message ID in step 3.

# SAFETY: the only settings we may give the adapter. They change how the ADAPTER listens and prints.
# None of them sends anything to the car. Do not add to this list without checking the command.
SETTINGS = {
    "ATD",     # back to normal settings
    "ATE0",    # don't repeat my commands
    "ATS0",    # no spaces, which is faster
    "ATH1",    # show message IDs
    "ATCAF0",  # show the data exactly as it is
    "ATCSM1",  # stay completely silent while listening
    "ATTP6",   # normal car network, short IDs
    "ATTP7",   # normal car network, long IDs
    "ATCRA",   # hear every ID
}
LABELS = {"driver_door": "Driver door", "passenger_door": "Front passenger door",
          "rear_left_door": "Rear left door", "rear_right_door": "Rear right door",
          "tailgate": "Tailgate"}


class Listener:
    def __init__(self, sock, log=None):
        self.sock = sock
        self.log = log

    def setting(self, command):
        """Give the adapter one setting. Returns True if it said OK."""
        if command not in SETTINGS and not re.fullmatch(r"ATCRA(?:[0-7][0-9A-F]{2}|[01][0-9A-F]{7})", command):
            raise ValueError("Not a listening setting")
        self.sock.settimeout(5)
        self.sock.sendall((command + "\r").encode("ascii"))
        reply = bytearray()
        deadline = time.monotonic() + 5
        while b">" not in reply:
            if time.monotonic() > deadline:
                raise TimeoutError("The adapter stopped answering")
            chunk = self.sock.recv(512)
            if not chunk:
                raise ConnectionError("The adapter disconnected")
            reply.extend(chunk)
        return b"OK" in reply

    def listen(self, seconds, id_digits=3):
        """Yield (ID, data) for each message heard during this many seconds."""
        deadline = time.monotonic() + seconds
        text, monitoring = "", False
        try:
            while time.monotonic() < deadline:
                if not monitoring:
                    self.sock.sendall(b"ATMA\r")  # "Monitor all": print whatever goes past.
                    monitoring = True
                self.sock.settimeout(0.3)
                try:
                    chunk = self.sock.recv(4096)
                except TimeoutError:
                    continue  # Silence is a normal result.
                if not chunk:
                    raise ConnectionError("The adapter disconnected")
                text += chunk.decode("ascii", "replace")
                # ">" means it stopped, usually because messages came faster than Bluetooth
                # could carry them ("BUFFER FULL"). Start it again next time round.
                if ">" in text:
                    monitoring = False
                *lines, text = re.split(r"[\r\n>]+", text)
                for line in lines:
                    message = parse_line(line, id_digits)
                    if message:
                        if self.log:
                            self.log.write(f"{time.time():.3f} {message[0]:0{id_digits}X} {message[1].hex()}\n")
                        yield message
        finally:
            if monitoring:
                self.stop()

    def stop(self):
        """Any key stops listening. A space is safe: Enter alone could repeat the last command."""
        self.sock.sendall(b" ")
        self.sock.settimeout(1)
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            try:
                chunk = self.sock.recv(4096)
            except TimeoutError:
                continue
            if not chunk or b">" in chunk:
                return
        raise TimeoutError("The adapter didn't stop listening")


def survey(listener):
    """Step 1. Returns the short IDs that can be heard, and how many long ones there were."""
    heard = {}
    for command, digits in (("ATTP6", 3), ("ATTP7", 8)):
        listener.setting(command)
        heard[digits] = {can_id for can_id, _ in listener.listen(SURVEY_SECONDS, digits)}
    listener.setting("ATTP6")
    return heard[3], len(heard[8])


def watch_doors(listener, seconds=None):
    """Step 2. Prints each change. Returns the names of the parts seen both open and closed."""
    seconds = DOOR_SECONDS if seconds is None else seconds
    listener.setting(f"ATCRA{DOORS_ID:03X}")
    last, seen, damaged = {}, {}, 0
    for can_id, data in listener.listen(seconds):
        doors = read_doors(can_id, data)
        if doors is None:
            damaged += 1
            continue
        if not last:
            print("  The door message is here.", flush=True)
        for name, is_open in doors.items():
            seen.setdefault(name, set()).add(is_open)
            if last.get(name) != is_open:
                print(f"  {datetime.now():%H:%M:%S}  {LABELS[name]}: {'OPEN' if is_open else 'closed'}", flush=True)
        last = doors
    if damaged:
        print(f"  {damaged} messages with this ID didn't pass the check and were ignored.")
    if not last:
        print("  The door message was never heard.")
    return [name for name, states in seen.items() if states == {True, False}]


def record_round(listener, ids):
    """Listen to each ID in turn, so that a slow Bluetooth link can keep up."""
    recording = {}
    for can_id in sorted(ids):
        listener.setting(f"ATCRA{can_id:03X}")
        recording[can_id] = [data for heard, data in listener.listen(SAMPLE_SECONDS) if heard == can_id]
    return recording


def find_lock(listener, ids, ask=input):
    """Step 3. Compares recordings taken with the car locked and unlocked."""
    rounds = []
    for number in range(LOCK_ROUNDS):
        word = "LOCK" if number % 2 == 0 else "UNLOCK"
        ask(f"  {word} the doors with the button inside, keep them all closed, then press Enter: ")
        print(f"  Recording, about {len(ids) * (SAMPLE_SECONDS + 0.4):.0f} seconds...", flush=True)
        rounds.append(record_round(listener, ids))
    codes = [sorted({read_lock_code(LOCK_ID, data) for data in r.get(LOCK_ID, [])} - {None}) for r in rounds]
    print(f"  Published lock position, locked/unlocked in turn: {codes}")
    return find_switches(rounds)


def main():
    address = os.environ.get("OBD_BLUETOOTH_ADDRESS")
    if not address:
        raise SystemExit("Set OBD_BLUETOOTH_ADDRESS, or save the address in local/obd-address")
    folder = Path(__file__).resolve().parents[1] / "local"
    folder.mkdir(exist_ok=True)
    path = folder / f"door-listen-{datetime.now():%Y%m%d-%H%M%S}.log"
    car = BluetoothOBD()
    try:
        with path.open("w", encoding="ascii") as log:
            car.sock.settimeout(10)
            car.sock.connect((address, 1))
            if b"ELM327" not in exchange(car.sock, "ATI").upper():
                raise ValueError("ELM327 identity not confirmed")
            if not pid_values(car.sock, "0100", 4, timeout=20):
                raise ValueError("The car didn't answer. Is the ignition on?")
            print("Connected, and the car is awake.")
            listener = Listener(car.sock, log)
            try:
                for command in ("ATE0", "ATS0", "ATH1", "ATCAF0", "ATCSM1"):
                    if not listener.setting(command):
                        print(f"  Note: the adapter didn't accept {command}.")
                        if command in ("ATH1", "ATCAF0"):
                            raise ValueError("This adapter can't show the car's own messages")

                print("\nStep 1: listening for every message...", flush=True)
                ids, long_ids = survey(listener)
                print(f"  Heard {len(ids)} different short IDs and {long_ids} long ones.")
                print("  " + (" ".join(f"{i:03X}" for i in sorted(ids)) or "(none)"))

                input(f"\nStep 2: press Enter, then open and close each door and the tailgate, one at a time.\n"
                      f"You have {DOOR_SECONDS} seconds: ")
                worked = watch_doors(listener)
                print("  Seen both open and closed: " + (", ".join(LABELS[n] for n in worked) or "nothing"))

                # Step 1 can miss rare messages, so always include the two we know about.
                if ids:
                    print("\nStep 3: looking for the lock.")
                    matches = find_lock(listener, ids | {DOORS_ID, LOCK_ID})
                    for can_id, byte, bit, locked in matches:
                        print(f"  Possible lock: ID {can_id:03X}, byte {byte}, bit {bit} (locked = {locked})")
                    if not matches:
                        print("  Nothing followed the lock.")
                elif not worked:
                    print("\nNothing can be heard at this port, so the gateway is probably keeping these\n"
                          "messages private. That is a useful answer: we need another place to listen.")
            finally:
                try:
                    listener.setting("ATCRA")
                    listener.setting("ATD")
                except (OSError, ValueError):
                    print("Unplug the Panlong and plug it back in before using it again.")
    except (OSError, ValueError) as exc:
        raise SystemExit(f"Stopped: {exc}") from exc
    except (KeyboardInterrupt, EOFError):
        print("\nStopped.")
    finally:
        car.close()
        print(f"\nSaved to local/{path.name}. Switch the ignition off and unplug the Panlong.")


if __name__ == "__main__":
    main()
