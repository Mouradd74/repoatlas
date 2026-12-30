import { defineConfig } from "@playwright/test";
export default defineConfig({
  webServer: {
    command: "python3 -m http.server 4189 --bind 127.0.0.1 --directory site",
    url: "http://127.0.0.1:4189/",
    stderr: "ignore",
  },
  use: {
    baseURL: "http://127.0.0.1:4189",
    launchOptions: { channel: process.env.CI ? "chromium" : "chrome" },
  },
});
