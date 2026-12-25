import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globalSetup: "./test/setup.ts",
    // الملفات تتشارك قاعدة اختبار واحدة
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
