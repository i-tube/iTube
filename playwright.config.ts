import { defineConfig } from "@playwright/test";
export default defineConfig({
  use: {
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
    baseURL: "http://127.0.0.1:4173",
    viewport: { width: 390, height: 844 },
  },
  webServer: { command: "npx vite preview --host 127.0.0.1", port: 4173 },
});
