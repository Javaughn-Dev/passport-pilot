import unittest
from bridge.fuel_bridge import valid_percent


class FuelTests(unittest.TestCase):
    def test_valid(self):
        for value in (0, 62.0, 100):
            self.assertEqual(valid_percent(value), value)

    def test_invalid(self):
        for value in (None, "unknown", -1, 101, float("nan"), float("inf")):
            self.assertIsNone(valid_percent(value))


if __name__ == "__main__":
    unittest.main()
