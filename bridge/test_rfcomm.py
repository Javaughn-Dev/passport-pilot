"""Optional read-only adapter command test; bypasses /dev/rfcomm0."""
import argparse
import socket

if __package__:
    from .bluetooth_obd import exchange
else:
    from bluetooth_obd import exchange


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("address", help="Locally verified adapter MAC")
    parser.add_argument("--channel", type=int, default=1)
    args = parser.parse_args()
    with socket.socket(socket.AF_BLUETOOTH, socket.SOCK_STREAM,
                       socket.BTPROTO_RFCOMM) as sock:
        sock.settimeout(10)
        sock.connect((args.address, args.channel))
        print("RFCOMM connected; testing adapter commands")
        for command in ("ATI", "ATRV"):
            try:
                print(command, repr(exchange(sock, command)))
            except (OSError, ValueError) as exc:
                print(f"Stopped after {command}: {exc}")
                break


if __name__ == "__main__":
    main()
