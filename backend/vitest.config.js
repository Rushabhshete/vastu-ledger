import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    setupFiles: ["./src/tests/setupSecurity.js"],
    globals: true,
    testTimeout: 10000,
  },
});
