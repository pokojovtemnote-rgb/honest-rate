import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      "./vitest.config.ts",
      {
        test: {
          name: "ui",
          include: ["src/ui/**/*.test.ts"],
          restoreMocks: true,
        },
      },
    ],
  },
});
