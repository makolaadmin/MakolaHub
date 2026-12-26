import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: [
      "packages/**/src/**/*.test.ts",
      "apps/web/src/**/*.test.{ts,tsx}",
      "apps/sync/src/**/*.test.ts",
      "supabase/functions/**/*.test.ts",
    ],
    environment: "node",
  },
});
