"""Read-only fuel telemetry. Default: local simulation. No actuator commands."""
import argparse
import os
from pathlib import Path
import sys
import time

if __package__:
    from .bluetooth_obd import BluetoothOBD
else:
    from bluetooth_obd import BluetoothOBD


def read_fuel(car):
    if isinstance(car, BluetoothOBD):
        return car.read_fuel()
    import obd
    result = car.query(obd.commands.FUEL_LEVEL)
    if result.is_null():
        return None
    return valid_percent(result.value.magnitude)


def valid_percent(value):
    try:
        value = float(value)
    except (ValueError, TypeError):
        return None
    return value if 0 <= value <= 100 else None


def connect_mqtt(host):
    import paho.mqtt.client as mqtt

    # A fresh session must not replay a queued reading after an outage.
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, reconnect_on_failure=False)
    if os.getenv("MQTT_USERNAME"):
        client.username_pw_set(os.environ["MQTT_USERNAME"], os.getenv("MQTT_PASSWORD"))
    client.connect(host, int(os.getenv("MQTT_PORT", "1883")), 60)
    client.loop_start()
    return client


def connect_bluetooth():
    car = BluetoothOBD()
    try:
        voltage, rpms = car.connect(os.environ["OBD_BLUETOOTH_ADDRESS"])
    except (OSError, ValueError):
        car.close()
        raise
    speed = " / ".join(f"{rpm:g}" for rpm in rpms) or "unknown"
    print(f"LIVE adapter: {voltage or 'unknown'} | Engine RPM: {speed}", flush=True)
    return car


def close_mqtt(client):
    client.disconnect()
    client.loop_stop()


def publish_confirmed(client, topic, payload, *, retain=False):
    message = client.publish(topic, payload, qos=1, retain=retain)
    message.wait_for_publish(timeout=10)
    if not message.is_published():
        raise RuntimeError("MQTT delivery not confirmed")


def wait_for_next(started, interval):
    # Count connection time as part of the interval so updates stay on schedule.
    time.sleep(max(0, started + interval - time.monotonic()))


def dash_matches():
    try:
        answer = input("Does this match the dashboard gauge? Type y to start sending: ")
    except EOFError:
        return False
    return answer.strip().lower() in {"y", "yes"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", action="store_true", help="Read actual vehicle")
    transport = parser.add_mutually_exclusive_group()
    transport.add_argument("--port", help="Verified serial device")
    transport.add_argument("--bluetooth", action="store_true",
                           help="Paired Panlong on channel 1; set OBD_BLUETOOTH_ADDRESS")
    parser.add_argument("--mqtt", action="store_true", help="Publish to configured broker")
    discovery = parser.add_mutually_exclusive_group()
    discovery.add_argument("--discover-sim", action="store_true",
                           help="Register only the simulated Home Assistant sensor and exit (requires --mqtt)")
    discovery.add_argument("--discover-live", action="store_true",
                           help="Register the live sensor without contacting the vehicle or sending a reading, "
                                "then exit (requires --mqtt)")
    parser.add_argument("--confirm", action="store_true",
                        help="Compare the first live reading with the dash before publishing")
    parser.add_argument("--once", action="store_true", help="Read once then exit")
    parser.add_argument("--interval", type=float, default=30)
    args = parser.parse_args()
    if (args.discover_sim or args.discover_live) and (
            not args.mqtt or args.live or args.port or args.bluetooth):
        parser.error("Sensor discovery requires --mqtt and no vehicle connection")
    if args.confirm and not (args.live and args.mqtt):
        parser.error("--confirm requires --live and --mqtt")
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
    topic = "passport/fuel" if args.live else "passport/sim/fuel"
    client = car = None
    failures = car_failures = 0
    try:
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
        if args.discover_sim or args.discover_live:
            filename, object_id, name = (
                ("live-fuel.discovery.json", "passport_pilot_fuel", "Passport Fuel") if args.discover_live
                else ("simulated-fuel.discovery.json", "passport_pilot_sim_fuel", "Passport Simulated Fuel"))
            config = Path(__file__).resolve().parents[1] / "home-assistant" / filename
            try:
                client = connect_mqtt(host)
                publish_confirmed(client, f"homeassistant/sensor/{object_id}/config",
                                  config.read_text(encoding="utf-8"), retain=True)
            except (OSError, RuntimeError) as exc:
                raise SystemExit(f"Home Assistant's broker is not reachable: {exc}") from exc
            print(f"Broker acknowledged discovery configuration for {name}.")
            return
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
                print(f"Sending a new reading every {args.interval:g} seconds. "
                      "It is quiet in between; press Ctrl+C to stop.", flush=True)
        while True:
            started = time.monotonic()
            try:
                if args.bluetooth and car is None:
                    car = connect_bluetooth()
                fuel = read_fuel(car) if args.live else 62.0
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
            label = "LIVE" if args.live else "SIMULATED"
            payload = "unknown" if fuel is None else f"{fuel:.1f}"
            if args.live and not args.mqtt:
                print("LIVE fuel: " + ("unavailable" if fuel is None else f"{payload}%"), flush=True)
            else:
                print(f"{label} {topic}: {payload}", flush=True)
            if args.mqtt:
                try:
                    if client is None:
                        client = connect_mqtt(host)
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
        pass
    finally:
        if car:
            car.close()
        if client is not None:
            close_mqtt(client)


if __name__ == "__main__":
    main()
