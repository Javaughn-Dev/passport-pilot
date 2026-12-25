"""Find nearby BLE adapters; don't assume any unverified address is the OBD adapter."""
import asyncio
from bleak import BleakScanner


async def main():
    for device in await BleakScanner.discover(timeout=15):
        print(f"{device.address} | {device.name}")


if __name__ == "__main__":
    asyncio.run(main())
