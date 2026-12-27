/** فحص المساعد قبل تشغيله. يكلف مالاً ويأخذ وقتاً، فلا يدخل في الاختبارات المعتادة */
import { defineConfig } from "vitest/config";

const HOUR = 3_600_000;

export default defineConfig({
  test: {
    include: ["evaluation/assistant.check.ts"],
    globalSetup: "./test/setup.ts",
    testTimeout: 4 * HOUR,
    hookTimeout: 60_000,
  },
});
