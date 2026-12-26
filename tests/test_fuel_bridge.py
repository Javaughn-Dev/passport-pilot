import io
import json
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

from bridge.fuel_bridge import engine_state, main, valid_percent


def sent(client, topic):
    """Every value sent to one topic, also checking that no reading is ever retained."""
    values = []
    for call in client.publish.call_args_list:
        if call.args[0] == topic:
            assert call.kwargs == {"qos": 1, "retain": False}, call
            values.append(call.args[1])
    return values


class FuelTests(unittest.TestCase):
    def test_valid(self):
        for value in (0, 62.0, 100):
            self.assertEqual(valid_percent(value), value)

    def test_invalid(self):
        for value in (None, "unknown", -1, 101, float("nan"), float("inf")):
            self.assertIsNone(valid_percent(value))

    def test_engine_state_needs_a_clear_answer(self):
        for rpms, expected in (([792.0], "ON"), ([785.0, 788.0], "ON"), ([0.0], "OFF"), ([0.0, 0.0], "OFF"),
                               ([], "unknown"), ([0.0, 640.0], "unknown")):
            with self.subTest(rpms=rpms):
                self.assertEqual(engine_state(rpms), expected)


@patch.dict("os.environ", {"MQTT_HOST": "broker.invalid"})
@patch("sys.stdout", new_callable=io.StringIO)
@patch("sys.stderr", new_callable=io.StringIO)
class SimulatedMqttTests(unittest.TestCase):
    def test_lost_ack_reconnects_for_next_sample(self, stderr, stdout):
        original, fresh = Mock(), Mock()
        original.publish.return_value.is_published.side_effect = [True, True, False]
        fresh.publish.return_value.is_published.return_value = True
        with patch("sys.argv", ["fuel_bridge.py", "--mqtt"]), \
             patch("bridge.fuel_bridge.connect_mqtt", side_effect=[original, fresh]), \
             patch("time.sleep", side_effect=[None, None, KeyboardInterrupt]):
            main()
        self.assertIn("unconfirmed", stderr.getvalue())
        original.disconnect.assert_called_once()
        original.loop_stop.assert_called_once()
        self.assertEqual(sent(fresh, "passport/sim/fuel"), ["62.0"])
        self.assertEqual(sent(fresh, "passport/sim/engine"), ["ON"])
        self.assertEqual({call.args[0] for call in fresh.publish.call_args_list},
                         {"passport/sim/fuel", "passport/sim/engine"})
        fresh.disconnect.assert_called_once()

    def test_simulated_engine_can_be_off(self, stderr, stdout):
        client = Mock()
        with patch("sys.argv", ["fuel_bridge.py", "--mqtt", "--once", "--sim-engine", "off"]), \
             patch("bridge.fuel_bridge.connect_mqtt", return_value=client):
            main()
        self.assertEqual(sent(client, "passport/sim/engine"), ["OFF"])

    def test_persistent_outage_stops_and_once_never_retries(self, stderr, stdout):
        for flags, attempts in (([], 3), (["--once"], 1)):
            with self.subTest(flags=flags), \
                 patch("sys.argv", ["fuel_bridge.py", "--mqtt", *flags]), \
                 patch("bridge.fuel_bridge.connect_mqtt", side_effect=OSError("offline")) as connect, \
                 patch("time.sleep") as wait:
                with self.assertRaisesRegex(SystemExit, "MQTT update failed"):
                    main()
                self.assertEqual(connect.call_count, attempts)
                self.assertEqual(wait.call_count, attempts - 1)


@patch.dict("os.environ", {"MQTT_HOST": "broker.invalid", "OBD_BLUETOOTH_ADDRESS": "synthetic"})
@patch("sys.stdout", new_callable=io.StringIO)
@patch("sys.stderr", new_callable=io.StringIO)
class LiveMqttTests(unittest.TestCase):
    ARGS = ["fuel_bridge.py", "--live", "--bluetooth", "--mqtt"]

    def run_live(self, fuels, *flags, answer="y", clients=None, sleeps=(KeyboardInterrupt,),
                 engine="ON"):
        clients = clients or [Mock()]
        with patch("sys.argv", [*self.ARGS, *flags]), \
             patch("bridge.fuel_bridge.BluetoothOBD") as factory, \
             patch("bridge.fuel_bridge.read_fuel", side_effect=fuels), \
             patch("bridge.fuel_bridge.read_engine", side_effect=[engine] * 9 if isinstance(engine, str) else engine), \
             patch("bridge.fuel_bridge.connect_mqtt", side_effect=clients) as connect, \
             patch("builtins.input", side_effect=[answer]), \
             patch("time.sleep", side_effect=sleeps):
            factory.return_value.connect.return_value = ("12.0V", [0])
            try:
                main()
            finally:
                factory.return_value.close.assert_called()
                self.car_connects = factory.return_value.connect.call_count
                self.connects = connect.call_count

    def test_confirmed_reading_is_refreshed_then_sent_live(self, stderr, stdout):
        client = Mock()
        self.run_live([28.6, 28.2], "--confirm", clients=[client])
        self.assertEqual(sent(client, "passport/fuel"), ["28.2"])

    def test_nothing_is_sent_without_a_confirmed_reading(self, stderr, stdout):
        for fuels, answer in (([28.6], "n"), ([28.6], ""), ([28.6], EOFError),
                              ([None], "y"), ([ConnectionError("gone")], "y")):
            with self.subTest(fuels=fuels, answer=answer):
                with self.assertRaises(SystemExit):
                    self.run_live(fuels, "--confirm", answer=answer)
                self.assertEqual(self.connects, 0)

    def test_vehicle_dropout_reconnects_and_sends_only_new_readings(self, stderr, stdout):
        client = Mock()
        self.run_live([28.6, TimeoutError(110, "Connection timed out"), 28.2],
                      clients=[client], sleeps=[None, None, KeyboardInterrupt])
        self.assertEqual(sent(client, "passport/fuel"), ["28.6", "28.2"])
        self.assertEqual(sent(client, "passport/engine"), ["ON", "ON"])
        self.assertEqual(self.car_connects, 3)
        self.assertIn("Nothing sent", stderr.getvalue())

    def test_each_reading_uses_a_new_link_on_a_steady_schedule(self, stderr, stdout):
        clock, events, waits = [0.0], [], []

        def connect(address):
            clock[0] += 4
            events.append("open")
            return "14.3V", [780]

        def sleep(seconds):
            events.append("wait")
            waits.append(seconds)
            clock[0] += seconds
            if len(waits) == 3:
                raise KeyboardInterrupt

        client = Mock()
        client.publish.side_effect = lambda *a, **k: (events.append("send"), Mock())[1]
        with patch("sys.argv", self.ARGS), \
             patch("bridge.fuel_bridge.BluetoothOBD") as factory, \
             patch("bridge.fuel_bridge.read_fuel", return_value=28.6), \
             patch("bridge.fuel_bridge.read_engine", return_value="ON"), \
             patch("bridge.fuel_bridge.connect_mqtt", return_value=client), \
             patch("time.monotonic", side_effect=lambda: clock[0]), \
             patch("time.sleep", side_effect=sleep):
            factory.return_value.connect.side_effect = connect
            factory.return_value.close.side_effect = lambda: events.append("close")
            main()
        self.assertEqual(events, ["open", "close", "send", "send", "wait"] * 3)
        self.assertEqual(waits, [30, 26, 26])
        self.assertEqual(stderr.getvalue(), "")

    def test_lasting_vehicle_disconnect_stops_without_repeating_last_value(self, stderr, stdout):
        client = Mock()
        with self.assertRaisesRegex(SystemExit, "Fuel unavailable"):
            self.run_live([28.6] + [ConnectionError("gone")] * 5, clients=[client], sleeps=[None] * 5)
        self.assertEqual(sent(client, "passport/fuel"), ["28.6"])
        self.assertEqual(self.car_connects, 6)

    def test_failed_reconnect_is_retried_and_its_socket_closed(self, stderr, stdout):
        client, cars = Mock(), [Mock(), Mock(), Mock()]
        for car in cars:
            car.connect.return_value = ("12.0V", [0])
        cars[1].connect.side_effect = OSError("Host is down")
        with patch("sys.argv", self.ARGS), \
             patch("bridge.fuel_bridge.BluetoothOBD", side_effect=cars), \
             patch("bridge.fuel_bridge.read_fuel", side_effect=[ConnectionError("gone"), 28.2]), \
             patch("bridge.fuel_bridge.read_engine", return_value="ON"), \
             patch("bridge.fuel_bridge.connect_mqtt", return_value=client), \
             patch("time.sleep", side_effect=[None, None, KeyboardInterrupt]):
            main()
        self.assertEqual(sent(client, "passport/fuel"), ["28.2"])
        for car in cars:
            car.close.assert_called_once()

    def test_engine_is_sent_live_with_every_reading(self, stderr, stdout):
        client = Mock()
        self.run_live([28.6] * 3, clients=[client], engine=["ON", "OFF", "unknown"],
                      sleeps=[None, None, KeyboardInterrupt])
        self.assertEqual(sent(client, "passport/engine"), ["ON", "OFF", "unknown"])
        self.assertEqual({call.args[0] for call in client.publish.call_args_list},
                         {"passport/fuel", "passport/engine"})

    def test_dropout_during_engine_reading_sends_nothing(self, stderr, stdout):
        client = Mock()
        self.run_live([28.6, 28.2], clients=[client], engine=[ConnectionError("gone"), "ON"],
                      sleeps=[None, KeyboardInterrupt])
        self.assertEqual(sent(client, "passport/fuel"), ["28.2"])

    def test_missing_live_value_is_unknown_not_zero(self, stderr, stdout):
        client = Mock()
        self.run_live([None], clients=[client])
        self.assertEqual(sent(client, "passport/fuel"), ["unknown"])

    def test_missed_ack_sends_a_new_reading_on_a_fresh_connection(self, stderr, stdout):
        original, fresh = Mock(), Mock()
        original.publish.return_value.is_published.return_value = False
        self.run_live([28.6, 28.2], clients=[original, fresh], sleeps=[None, KeyboardInterrupt])
        original.disconnect.assert_called_once()
        self.assertEqual(sent(fresh, "passport/fuel"), ["28.2"])
        self.assertIn("LIVE update unconfirmed", stderr.getvalue())

    def test_live_outage_stops_after_three_failures(self, stderr, stdout):
        with self.assertRaisesRegex(SystemExit, "MQTT update failed"):
            self.run_live([28.6] * 3, clients=[OSError("offline")] * 3, sleeps=[None] * 3)
        self.assertEqual(self.connects, 3)

    def test_live_discovery_registers_only_the_live_sensors(self, stderr, stdout):
        client = Mock()
        with patch("sys.argv", ["fuel_bridge.py", "--mqtt", "--discover-live"]), \
             patch("bridge.fuel_bridge.BluetoothOBD") as car, \
             patch("bridge.fuel_bridge.connect_mqtt", return_value=client):
            main()
        car.assert_not_called()
        root = Path(__file__).resolve().parents[1] / "home-assistant"
        found = {}
        for call in client.publish.call_args_list:
            self.assertTrue(call.kwargs["retain"])
            found[call.args[0]] = json.loads(call.args[1])
        self.assertEqual(set(found), {"homeassistant/sensor/passport_pilot_fuel/config",
                                      "homeassistant/binary_sensor/passport_pilot_engine/config"})
        for name, live in zip(("fuel", "engine"), found.values()):
            sim = json.loads((root / f"simulated-{name}.discovery.json").read_text())
            self.assertEqual((live["state_topic"], live["expire_after"]), (f"passport/{name}", 90))
            self.assertEqual((sim["state_topic"], sim["expire_after"]), (f"passport/sim/{name}", 90))
            for key in ("unique_id", "default_entity_id", "state_topic"):
                self.assertNotEqual(live[key], sim[key])


if __name__ == "__main__":
    unittest.main()
