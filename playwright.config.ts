import { defineConfig } from "@playwright/test";
export default defineConfig({
  use: {
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
    baseURL: "http://127.0.0.1:4174",
    viewport: { width: 390, height: 844 },
  },
  webServer: { command: "PORT=4174 node server.mjs", port: 4174 },
});
