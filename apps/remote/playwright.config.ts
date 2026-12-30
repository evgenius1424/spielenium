import { defineConfig } from "@playwright/test";

const RELAY_PORT = 7447;
const APP_PORT = 4173;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    launchOptions: {
      args: [
        "--allow-loopback-in-peer-connection",
        "--disable-features=WebRtcHideLocalIpsWithMdns",
      ],
    },
    baseURL: `http://localhost:${APP_PORT}`,
  },
  webServer: [
    {
      command: "node --experimental-strip-types e2e/relay.ts",
      port: RELAY_PORT,
      env: { RELAY_PORT: String(RELAY_PORT) },
    },
    {
      command: `vite build --outDir dist-e2e && vite preview --outDir dist-e2e --port ${APP_PORT} --strictPort`,
      port: APP_PORT,
      env: {
        VITE_NOSTR_RELAYS: `ws://127.0.0.1:${RELAY_PORT}`,
        VITE_MQTT_BROKERS: "",
        VITE_TEST_STUN: `stun:127.0.0.1:${RELAY_PORT}`,
      },
    },
  ],
});
