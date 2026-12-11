import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.js"],
    // Boundary guard uses node:test (see npm run test:boundaries)
    exclude: ["tests/boundaries/**"],
  },
});
