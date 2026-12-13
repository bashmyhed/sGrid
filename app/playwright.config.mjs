import { defineConfig } from "@playwright/test";
import process from "node:process";
export default defineConfig({
  testDir: "./tests",
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:15173",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: [
    {
      command: "cd ../backend && .venv/bin/python -m scripts.browser_server",
      url: "http://127.0.0.1:18100/health",
    },
    {
      command: "npm run dev -- --host 127.0.0.1 --port 15173 --strictPort --bypass-lock",
      env: {
        SEHRMS_UPSTREAM: "http://127.0.0.1:18100",
        VITE_USE_MOCK: "false",
      },
      url: "http://127.0.0.1:15173",
    },
  ],
});
