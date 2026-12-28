/*
 * tunnel.h: the encrypted tunnel (WireGuard) from the ESP32 to your house.
 *
 * It is only used away from home. home_assistant.h decides when to open and close it.
 *
 * We use the WireGuard library's inner parts directly instead of its ready-made "WireGuard" class.
 * That class crashed the board when it closed the tunnel while a connection was still ending.
 * Here, connections always end first, and all the work happens on the network system's own thread.
 */
#pragma once
#include <Arduino.h>
#include <WiFi.h>
#include <WireGuard-ESP32.h>
#include <lwip/ip.h>
#include <lwip/netif.h>
#include <lwip/tcpip.h>
extern "C" {
#include <wireguard-platform.h>
#include <wireguardif.h>
}

netif tunnelLink;               // The tunnel, as the network system sees it.
netif *normalLink = nullptr;    // The ordinary connection, to go back to afterward.
bool tunnelOpen = false;

/** What is needed to open the tunnel. */
struct TunnelSettings {
  IPAddress address;            // The ESP32's own address inside the tunnel.
  IPAddress house;              // Your house's address on the internet.
  uint16_t port;
  const char *privateKey;
  const char *serverKey;
};
TunnelSettings tunnelSettings;

/** Runs some work on the network system's own thread, and waits until it is done. */
void onNetworkThread(void (*work)()) {
  static SemaphoreHandle_t done = xSemaphoreCreateBinary();
  static void (*job)();
  job = work;
  if (tcpip_callback([](void *) { job(); xSemaphoreGive(done); }, nullptr) == ERR_OK) {
    xSemaphoreTake(done, portMAX_DELAY);
  }
}

/** Starts opening the tunnel. Returns false if it couldn't start. */
bool startTunnel(const TunnelSettings &settings) {
  if (tunnelOpen) return true;
  tunnelSettings = settings;
  wireguard_platform_init();
  onNetworkThread([] {
    const TunnelSettings &use = tunnelSettings;
    wireguardif_init_data device = {};
    device.private_key = use.privateKey;
    device.listen_port = use.port;

    ip4_addr_t address, mask, none;
    ip4_addr_set_u32(&address, (uint32_t)use.address);
    ip4_addr_set_u32(&mask, 0xFFFFFFFF);
    ip4_addr_set_zero(&none);
    memset(&tunnelLink, 0, sizeof(tunnelLink));
    if (!netif_add(&tunnelLink, &address, &mask, &none, &device, &wireguardif_init, &ip_input)) return;
    netif_set_up(&tunnelLink);

    wireguardif_peer house;
    wireguardif_peer_init(&house);
    house.public_key = use.serverKey;
    house.preshared_key = nullptr;
    ip_addr_set_ip4_u32(&house.endpoint_ip, (uint32_t)use.house);
    house.endport_port = use.port;
    // Let any address through the tunnel. OPNsense limits what the ESP32 can really reach.
    ip_addr_set_ip4_u32(&house.allowed_ip, 0);
    ip_addr_set_ip4_u32(&house.allowed_mask, 0);
    uint8_t number = WIREGUARDIF_INVALID_INDEX;
    if (wireguardif_add_peer(&tunnelLink, &house, &number) != ERR_OK ||
        wireguardif_connect(&tunnelLink, number) != ERR_OK) {
      wireguardif_shutdown(&tunnelLink);
      netif_remove(&tunnelLink);
      return;
    }
    // From now on, send everything through the tunnel.
    normalLink = netif_default;
    netif_set_default(&tunnelLink);
    tunnelOpen = true;
  });
  return tunnelOpen;
}

/** True once your house has answered. */
bool tunnelConnected() { return tunnelOpen && netif_is_link_up(&tunnelLink); }

/** Closes the tunnel, if it is open. */
void closeTunnel() {
  if (!tunnelOpen) return;
  onNetworkThread([] {
    // Taking away the tunnel's address makes the network system end every connection using it.
    // This must come first, while the tunnel still works. Otherwise the board crashes.
    netif_set_ipaddr(&tunnelLink, IP4_ADDR_ANY4);
    netif_set_default(normalLink);
    netif_set_down(&tunnelLink);
    wireguardif_shutdown(&tunnelLink);
    netif_remove(&tunnelLink);
    normalLink = nullptr;
    tunnelOpen = false;
  });
}
