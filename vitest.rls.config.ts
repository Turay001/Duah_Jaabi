import { defineConfig } from "vitest/config";
import path from "node:path";

// Dedicated config for tests that must run against real local Supabase.
export default defineConfig({
  test: {
    environment: "node",
    globals: true,
    include: ["tests/rls/**/*.test.ts"],
    fileParallelism: false,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
