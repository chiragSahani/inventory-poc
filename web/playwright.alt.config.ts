import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

export default defineConfig({
  ...base,
  use: { ...base.use, baseURL: "http://localhost:5199" },
  webServer: { command: "pnpm dev --port 5199 --strictPort", url: "http://localhost:5199/login", reuseExistingServer: true, timeout: 120000 },
});
