import io
import unittest
from unittest.mock import Mock, patch

from bridge.fuel_bridge import main, valid_percent


class FuelTests(unittest.TestCase):
    def test_valid(self):
        for value in (0, 62.0, 100):
            self.assertEqual(valid_percent(value), value)

    def test_invalid(self):
        for value in (None, "unknown", -1, 101, float("nan"), float("inf")):
            self.assertIsNone(valid_percent(value))


@patch.dict("os.environ", {"MQTT_HOST": "broker.invalid"})
@patch("sys.stdout", new_callable=io.StringIO)
@patch("sys.stderr", new_callable=io.StringIO)
class SimulatedMqttTests(unittest.TestCase):
    def test_lost_ack_reconnects_for_next_sample(self, stderr, stdout):
        original, fresh = Mock(), Mock()
        original.publish.return_value.is_published.side_effect = [True, False]
        fresh.publish.return_value.is_published.return_value = True
        with patch("sys.argv", ["fuel_bridge.py", "--mqtt"]), \
             patch("bridge.fuel_bridge.connect_mqtt", side_effect=[original, fresh]), \
             patch("time.sleep", side_effect=[None, None, KeyboardInterrupt]):
            main()
        self.assertIn("unconfirmed", stderr.getvalue())
        original.disconnect.assert_called_once()
        original.loop_stop.assert_called_once()
        fresh.publish.assert_called_once_with("passport/sim/fuel", "62.0", qos=1, retain=False)
        fresh.disconnect.assert_called_once()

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


if __name__ == "__main__":
    unittest.main()
