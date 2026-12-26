import { mkdirSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";
import { MESSAGES_FILE } from "./our-side.ts";

mkdirSync("test-results", { recursive: true });
/** متجر صنعه make-shop.sh. انظر README */
const shop = process.env.SHOP_DIR ?? "/tmp/dahab-shop";

/** متجر ووكومرس كامل أمام سيرفرنا الحقيقي ببيانات وهمية */
export default defineConfig({
  testMatch: "*.spec.ts",
  workers: 1,
  timeout: 120_000,
  // مجلد آخر، حتى لا يمسح Playwright سجل الرسائل عند بدايته
  outputDir: "test-results/runs",
  use: {
    ...devices["Desktop Chrome"],
    actionTimeout: 15_000,
    baseURL: "http://localhost:8090",
    trace: "retain-on-failure",
    launchOptions: {
      ...(process.env.CHROMIUM_PATH && { executablePath: process.env.CHROMIUM_PATH }),
    },
  },
  webServer: [
    {
      command: `node test/e2e-server.ts > "${MESSAGES_FILE}"`,
      cwd: "../../../apps/api",
      url: "http://127.0.0.1:4100/api/health",
      // المتجر على هذا الجهاز، والإشعارات لا تصل في العمل الحقيقي إلى عنوان كهذا. والإضافة تنزل من السيرفر نفسه
      env: { WEBHOOKS_LOCAL: "true", API_ORIGIN: "http://localhost:4100" },
    },
    {
      // المتجر ينادي نفسه ليعمل في الخلفية، فيحتاج أكثر من عامل
      command: `PHP_CLI_SERVER_WORKERS=6 php -S localhost:8090 -t "${shop}"`,
      url: "http://localhost:8090/wp-login.php",
      stderr: "ignore",
    },
  ],
});
