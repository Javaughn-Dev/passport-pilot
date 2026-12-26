"""Read-only fuel and engine telemetry. Default: local simulation. No actuator commands.

PLAIN-ENGLISH GUIDE
This program is the bridge between the car and Home Assistant. Every 30 seconds it:
  1. asks the car for the fuel level and engine speed (or uses practice numbers), then
  2. sends the answers to Home Assistant's "mail room", called MQTT.

You normally start it with one of these, from the project folder:
  bash simulate-fuel.sh   practice numbers, no car needed
  bash live-fuel.sh       the real car

WORDS YOU'LL SEE
  topic      an address in the mail room, such as passport/fuel
  publish    send a message to a topic
  broker     the mail room itself (Mosquitto, running with Home Assistant)
  discovery  a message that tells Home Assistant to create a sensor
  None       "no value". It is never the same as 0, which would mean an empty tank.
"""
import argparse
import os
from pathlib import Path
import sys
import time

if __package__:
    from .bluetooth_obd import BluetoothOBD
else:
    from bluetooth_obd import BluetoothOBD

# SAFE TO CHANGE: the practice fuel level used by simulate-fuel.sh.
SIMULATED_FUEL = 62.0

# The sensors to create in Home Assistant: (settings file, ID, name).
# The ID must stay the same, or Home Assistant will create a second copy of the sensor.
LIVE_SENSORS = (
    ("live-fuel.discovery.json", "sensor/passport_pilot_fuel", "Passport Fuel"),
    ("live-engine.discovery.json", "binary_sensor/passport_pilot_engine", "Passport Engine"),
)
SIMULATED_SENSORS = (
    ("simulated-fuel.discovery.json", "sensor/passport_pilot_sim_fuel", "Passport Simulated Fuel"),
    ("simulated-engine.discovery.json", "binary_sensor/passport_pilot_sim_engine",
     "Passport Simulated Engine"),
)


# ---- Reading the car ----

def read_fuel(car):
    """Return the fuel percentage, or None if the car gave no clear answer."""
    if isinstance(car, BluetoothOBD):
        return car.read_fuel()
    # Any other adapter goes through the python-OBD library.
    import obd
    result = car.query(obd.commands.FUEL_LEVEL)
    if result.is_null():
        return None
    return valid_percent(result.value.magnitude)


def read_engine(car):
    """Return "ON", "OFF" or "unknown"."""
    if isinstance(car, BluetoothOBD):
        return engine_state(car.read_rpms())
    import obd
    result = car.query(obd.commands.RPM)
    return engine_state([] if result.is_null() else [result.value.magnitude])


def engine_state(rpms):
    """Turn engine speeds into a status. RPM is how many times the engine turns each minute."""
    if not rpms:
        return "unknown"  # No answer doesn't prove the engine is off.
    if all(rpm > 0 for rpm in rpms):
        return "ON"
    if all(rpm == 0 for rpm in rpms):
        return "OFF"
    return "unknown"  # The car's computers disagree, for example just as the engine starts.


def valid_percent(value):
    """Return the value if it is a sensible percentage, otherwise None."""
    try:
        value = float(value)
    except (ValueError, TypeError):
        return None
    return value if 0 <= value <= 100 else None


def connect_bluetooth():
    """Connect to the Panlong adapter and print what it reports."""
    car = BluetoothOBD()
    try:
        voltage, rpms = car.connect(os.environ["OBD_BLUETOOTH_ADDRESS"])
    except (OSError, ValueError):
        car.close()
        raise
    speed = " / ".join(f"{rpm:g}" for rpm in rpms) or "unknown"
    print(f"LIVE adapter: {voltage or 'unknown'} | Engine RPM: {speed}", flush=True)
    return car


# ---- Sending to Home Assistant ----

def connect_mqtt(host):
    """Log in to the broker using the settings in your private .env file."""
    import paho.mqtt.client as mqtt

    # A fresh session must not replay a queued reading after an outage.
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, reconnect_on_failure=False)
    if os.getenv("MQTT_USERNAME"):
        client.username_pw_set(os.environ["MQTT_USERNAME"], os.getenv("MQTT_PASSWORD"))
    client.connect(host, int(os.getenv("MQTT_PORT", "1883")), 60)
    client.loop_start()
    return client


def close_mqtt(client):
    client.disconnect()
    client.loop_stop()


def publish_confirmed(client, topic, payload, *, retain=False):
    """Send one message and wait for the broker to confirm that it arrived."""
    # retain=True asks the broker to keep the message. We only do that for sensor settings,
    # never for readings, so an old fuel level can't reappear later.
    message = client.publish(topic, payload, qos=1, retain=retain)
    message.wait_for_publish(timeout=10)
    if not message.is_published():
        raise RuntimeError("MQTT delivery not confirmed")


# ---- Small helpers ----

def wait_for_next(started, interval):
    """Pause until it's time for the next reading."""
    # Count connection time as part of the interval so updates stay on schedule.
    time.sleep(max(0, started + interval - time.monotonic()))


def dash_matches():
    """Ask you to compare the reading with the car's own gauge."""
    try:
        answer = input("Does this match the dashboard gauge? Type y to start sending: ")
    except EOFError:
        return False
    return answer.strip().lower() in {"y", "yes"}


def main():
    # ---- Step 1: understand the options given on the command line ----
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--live", action="store_true", help="Read actual vehicle")
    transport = parser.add_mutually_exclusive_group()
    transport.add_argument("--port", help="Verified serial device")
    transport.add_argument("--bluetooth", action="store_true",
                           help="Paired Panlong on channel 1; set OBD_BLUETOOTH_ADDRESS")
    parser.add_argument("--mqtt", action="store_true", help="Publish to configured broker")
    discovery = parser.add_mutually_exclusive_group()
    discovery.add_argument("--discover-sim", action="store_true",
                           help="Register only the simulated Home Assistant sensors and exit (requires --mqtt)")
    discovery.add_argument("--discover-live", action="store_true",
                           help="Register the live sensors without contacting the vehicle or sending a reading, "
                                "then exit (requires --mqtt)")
    parser.add_argument("--confirm", action="store_true",
                        help="Compare the first live reading with the dash before publishing")
    parser.add_argument("--sim-engine", choices=("on", "off"),
                        help="Simulated engine status (default: on)")
    parser.add_argument("--once", action="store_true", help="Read once then exit")
    parser.add_argument("--interval", type=float, default=30, help="Seconds between readings")
    args = parser.parse_args()

    # Stop early, with a clear message, if the options don't make sense together.
    if (args.discover_sim or args.discover_live) and (
            not args.mqtt or args.live or args.port or args.bluetooth):
        parser.error("Sensor discovery requires --mqtt and no vehicle connection")
    if args.confirm and not (args.live and args.mqtt):
        parser.error("--confirm requires --live and --mqtt")
    if args.sim_engine and args.live:
        parser.error("--sim-engine is only for simulation")
    if args.live and not (args.port or args.bluetooth):
        parser.error("--live requires --port or --bluetooth")
    if args.bluetooth and not args.live:
        parser.error("--bluetooth requires --live")
    if args.bluetooth and not os.getenv("OBD_BLUETOOTH_ADDRESS"):
        parser.error("Set OBD_BLUETOOTH_ADDRESS to the verified adapter address")
    if not args.interval > 0:
        parser.error("--interval must be positive")
    host = os.getenv("MQTT_HOST") if args.mqtt else None
    if args.mqtt and not host:
        parser.error("Set MQTT_HOST before publishing")

    # Real and practice readings go to different topics, so they can never be mixed up.
    base = "passport" if args.live else "passport/sim"
    label = "LIVE" if args.live else "SIMULATED"
    client = car = None
    failures = car_failures = 0
    try:
        # ---- Step 2: connect to the car (live mode only) ----
        if args.bluetooth:
            try:
                car = connect_bluetooth()
            except (OSError, ValueError) as exc:
                raise SystemExit(f"Fuel unavailable: {exc}") from exc
        elif args.live:
            import obd
            car = obd.OBD(args.port)
            if not car.is_connected():
                raise RuntimeError("ECU connection failed; check adapter and ignition")

        # ---- Or: only create the sensors in Home Assistant, then stop ----
        if args.discover_sim or args.discover_live:
            folder = Path(__file__).resolve().parents[1] / "home-assistant"
            try:
                client = connect_mqtt(host)
                for filename, object_id, name in LIVE_SENSORS if args.discover_live else SIMULATED_SENSORS:
                    publish_confirmed(client, f"homeassistant/{object_id}/config",
                                      (folder / filename).read_text(encoding="utf-8"), retain=True)
                    print(f"Broker acknowledged discovery configuration for {name}.")
            except (OSError, RuntimeError) as exc:
                raise SystemExit(f"Home Assistant's broker is not reachable: {exc}") from exc
            return

        # ---- Step 3: show the first reading and ask whether it matches the dash ----
        if args.confirm:
            try:
                fuel = read_fuel(car)
            except (OSError, ValueError) as exc:
                raise SystemExit(f"Fuel unavailable: {exc}") from exc
            if fuel is None:
                raise SystemExit("Fuel unavailable: no clear reading. Nothing was sent.")
            print(f"LIVE fuel: {fuel:.1f}% (not sent yet)", flush=True)
            if not dash_matches():
                raise SystemExit("Stopped. Nothing was sent to Home Assistant.")
            if not args.once:
                print(f"Sending new readings every {args.interval:g} seconds. "
                      "It is quiet in between; press Ctrl+C to stop.", flush=True)

        # ---- Step 4: read, send, wait, and repeat until Ctrl+C ----
        while True:
            started = time.monotonic()
            try:
                if args.bluetooth and car is None:
                    car = connect_bluetooth()
                if args.live:
                    fuel = read_fuel(car)
                    engine = read_engine(car)
                else:
                    fuel = SIMULATED_FUEL
                    engine = (args.sim_engine or "on").upper()
                car_failures = 0
                if args.bluetooth:
                    # The Panlong drops an idle link, so connect afresh for each reading.
                    car.close()
                    car = None
            except (OSError, ValueError) as exc:
                car_failures += 1
                if args.once or not args.bluetooth or car_failures >= 5:
                    raise SystemExit(f"Fuel unavailable: {exc}") from exc
                # Send nothing: Home Assistant expires the last reading by itself.
                if car:
                    car.close()
                    car = None
                print(f"Vehicle read failed ({exc}). Nothing sent; reconnecting at the next interval.",
                      file=sys.stderr, flush=True)
                wait_for_next(started, args.interval)
                continue

            # Each reading is a topic and the text to send to it.
            readings = (
                (f"{base}/fuel", "unknown" if fuel is None else f"{fuel:.1f}"),
                (f"{base}/engine", engine),
            )
            for topic, payload in readings:
                print(f"{label} {topic}: {payload}", flush=True)

            if args.mqtt:
                try:
                    if client is None:
                        client = connect_mqtt(host)
                    for topic, payload in readings:
                        publish_confirmed(client, topic, payload)
                    failures = 0
                except (OSError, RuntimeError) as exc:
                    failures += 1
                    if args.once or failures >= 3:
                        raise SystemExit(f"MQTT update failed: {exc}") from exc
                    if client is not None:
                        close_mqtt(client)
                        client = None
                    print(f"{label} update unconfirmed; reconnecting at the next interval.",
                          file=sys.stderr, flush=True)
            if args.once:
                break
            wait_for_next(started, args.interval)
    except KeyboardInterrupt:
        pass  # Ctrl+C is the normal way to stop.
    finally:
        # Always hang up properly, even after an error.
        if car:
            car.close()
        if client is not None:
            close_mqtt(client)


if __name__ == "__main__":
    main()
