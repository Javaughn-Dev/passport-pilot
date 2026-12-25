"""Read-only fuel telemetry. Default: local simulation. No actuator commands."""
import argparse
import os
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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", action="store_true", help="Read actual vehicle")
    transport = parser.add_mutually_exclusive_group()
    transport.add_argument("--port", help="Verified serial device")
    transport.add_argument("--bluetooth", action="store_true",
                           help="Paired Panlong on channel 1; set OBD_BLUETOOTH_ADDRESS")
    parser.add_argument("--mqtt", action="store_true", help="Publish to configured broker")
    parser.add_argument("--once", action="store_true", help="Read once then exit")
    parser.add_argument("--interval", type=float, default=30)
    args = parser.parse_args()
    if args.live and not (args.port or args.bluetooth):
        parser.error("--live requires --port or --bluetooth")
    if args.bluetooth and not args.live:
        parser.error("--bluetooth requires --live")
    if args.bluetooth and not os.getenv("OBD_BLUETOOTH_ADDRESS"):
        parser.error("Set OBD_BLUETOOTH_ADDRESS to the verified adapter address")
    if not args.interval > 0:
        parser.error("--interval must be positive")
    topic = "passport/fuel" if args.live else "passport/sim/fuel"
    client = car = None
    try:
        if args.bluetooth:
            try:
                car = BluetoothOBD()
                voltage, rpms = car.connect(os.environ["OBD_BLUETOOTH_ADDRESS"])
            except (OSError, ValueError) as exc:
                raise SystemExit(f"Fuel unavailable: {exc}") from exc
            speed = " / ".join(f"{rpm:g}" for rpm in rpms) or "unknown"
            print(f"LIVE adapter: {voltage or 'unknown'} | Engine RPM: {speed}")
        elif args.live:
            import obd
            car = obd.OBD(args.port)
            if not car.is_connected():
                raise RuntimeError("ECU connection failed; check adapter and ignition")
        if args.mqtt:
            import paho.mqtt.client as mqtt
            host = os.getenv("MQTT_HOST")
            if not host:
                parser.error("Set MQTT_HOST before publishing")
            client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
            if os.getenv("MQTT_USERNAME"):
                client.username_pw_set(os.environ["MQTT_USERNAME"], os.getenv("MQTT_PASSWORD"))
            client.connect(host, int(os.getenv("MQTT_PORT", "1883")), 60)
            client.loop_start()
        while True:
            try:
                fuel = read_fuel(car) if args.live else 62.0
            except (OSError, ValueError) as exc:
                raise SystemExit(f"Fuel unavailable: {exc}") from exc
            label = "LIVE" if args.live else "SIMULATED"
            payload = "unknown" if fuel is None else f"{fuel:.1f}"
            if args.live and not args.mqtt:
                print("LIVE fuel: " + ("unavailable" if fuel is None else f"{payload}%"), flush=True)
            else:
                print(f"{label} {topic}: {payload}", flush=True)
            if client:
                message = client.publish(topic, payload, qos=1, retain=False)
                message.wait_for_publish(timeout=10)
                if not message.is_published():
                    raise RuntimeError("MQTT delivery not confirmed")
            if args.once:
                break
            time.sleep(args.interval)
    except KeyboardInterrupt:
        pass
    finally:
        if car:
            car.close()
        if client:
            client.disconnect()
            client.loop_stop()


if __name__ == "__main__":
    main()
