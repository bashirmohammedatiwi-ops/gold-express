import { defineConfig } from "@playwright/test";

/** ملفا التنصيب نفساهما على هاتف موصول، أمام نسخة تدريب. التشغيل في .github/workflows/phones.yml */
export default defineConfig({
  testDir: "android",
  testMatch: "*.spec.ts",
  workers: 1,
  timeout: 240_000,
  outputDir: "test-results/android",
});
