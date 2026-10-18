import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

import { cspMeta } from "./src/lib/csp";

export default defineConfig({
  plugins: [react(), tailwindcss(), cspMeta()],
  server: { proxy: { "/api": "http://localhost:3000" } },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    globals: true,
    // Room for a 10s wait (see setup.ts) inside one test.
    testTimeout: 15_000,
  },
});
