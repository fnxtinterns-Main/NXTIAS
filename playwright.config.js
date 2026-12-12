// @ts-check
const { defineConfig } = require("@playwright/test");

const E2E_PORT = Number(process.env.E2E_PORT || 3005);
const E2E_BASE = process.env.E2E_BASE_URL || `http://127.0.0.1:${E2E_PORT}`;

module.exports = defineConfig({
  testDir: "./tests/e2e",
  timeout: 15000,
  expect: { timeout: 5000 },
  workers: 1,
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }], ["json", { outputFile: "test-results/pw-results.json" }]],
  globalSetup: process.env.E2E_BASE_URL ? undefined : require.resolve("./tests/e2e/global-setup.js"),
  globalTeardown: process.env.E2E_BASE_URL ? undefined : require.resolve("./tests/e2e/global-teardown.js"),
  use: {
    baseURL: E2E_BASE,
    headless: true,
    actionTimeout: 8000,
    navigationTimeout: 10000,
    trace: "off",
  },
});
