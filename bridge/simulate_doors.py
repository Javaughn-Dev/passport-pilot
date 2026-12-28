"""Pretend doors and lock for trying the app and the notifications. Never contacts the car.

PLAIN-ENGLISH GUIDE
Start it with: bash simulate-doors.sh
Type a number and press Enter to open or close that part. Type L to lock or unlock.
Everything goes to "simulated" sensors, so it can't be mistaken for the real car.
"""
import json
import os
import select
import sys

if __package__:
    from .car_messages import DOOR_BITS
    from .fuel_bridge import SIMULATED_FUEL, close_mqtt, connect_mqtt, publish_confirmed
else:
    from car_messages import DOOR_BITS
    from fuel_bridge import SIMULATED_FUEL, close_mqtt, connect_mqtt, publish_confirmed

RESEND_SECONDS = 30  # Home Assistant shows "Unavailable" after 90 seconds without news.
KEYS = dict(zip("12345", DOOR_BITS))  # 1 = driver_door ... 5 = tailgate


def sensor_settings(simulated):
    """The messages that create the six sensors in Home Assistant: {topic: settings}."""
    title, short, base = (("Passport Simulated", "passport_pilot_sim", "passport/sim") if simulated
                          else ("Passport", "passport_pilot", "passport"))
    result = {}
    for name in (*DOOR_BITS, "lock"):
        # Home Assistant's own rule for a "lock" sensor: ON means UNLOCKED, OFF means locked.
        kind = "lock" if name == "lock" else "door"
        result[f"homeassistant/binary_sensor/{short}_{name}/config"] = {
            "name": f"{title} {name.replace('_', ' ').title()}",
            "unique_id": f"{short}_{name}",
            "default_entity_id": f"binary_sensor.{title.lower().replace(' ', '_')}_{name}",
            "state_topic": f"{base}/body",
            "device_class": kind,
            "qos": 1,
            "expire_after": 90,
            # Anything except a clear ON or OFF becomes "unknown".
            "value_template": "{{ value_json.%s if value_json.%s in ['ON', 'OFF'] else 'None' }}" % (name, name),
        }
    return result


def body_message(opened, locked):
    """One message with everything in it, so that the parts always belong together."""
    state = {name: "ON" if name in opened else "OFF" for name in DOOR_BITS}
    state["lock"] = "OFF" if locked else "ON"  # ON means unlocked, as explained above.
    return json.dumps(state)


def show(opened, locked):
    for key, name in KEYS.items():
        print(f"  {key}  {name.replace('_', ' '):16} {'OPEN' if name in opened else 'closed'}")
    print(f"  L  {'lock':16} {'locked' if locked else 'UNLOCKED'}")


def main():
    host = os.getenv("MQTT_HOST")
    if not host:
        raise SystemExit("Set MQTT_HOST first")
    opened, locked, client = set(), True, None
    print("SIMULATED doors and lock. Type 1-5 or L, then Enter. Press Ctrl+C to stop.")
    show(opened, locked)
    try:
        client = connect_mqtt(host)
        for topic, settings in sensor_settings(simulated=True).items():
            publish_confirmed(client, topic, json.dumps(settings), retain=True)
        while True:
            publish_confirmed(client, "passport/sim/body", body_message(opened, locked))
            # Send these too, because the app dims the car when it doesn't know about the engine.
            publish_confirmed(client, "passport/sim/fuel", str(SIMULATED_FUEL))
            publish_confirmed(client, "passport/sim/engine", "OFF")
            # Wait for you to type something, or for the time to send again.
            if not select.select([sys.stdin], [], [], RESEND_SECONDS)[0]:
                continue
            line = sys.stdin.readline()
            if not line:
                break
            for key in line.strip().lower():
                if key in KEYS:
                    opened ^= {KEYS[key]}  # Opens it if it was closed, and the other way round.
                elif key == "l":
                    locked = not locked
            show(opened, locked)
    except KeyboardInterrupt:
        pass
    except (OSError, RuntimeError) as exc:
        raise SystemExit(f"Home Assistant's broker didn't confirm: {exc}. Start this again.") from exc
    finally:
        if client is not None:
            close_mqtt(client)


if __name__ == "__main__":
    main()
