/**
 * يكتب عقود السيرفر وثوابته بلغة Dart لتطبيقي الهاتف، فلا تُكتب مرتين ولا تختلف.
 * التشغيل: pnpm contracts:dart. واختبار في الحزمة يفشل إذا نُسي.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dartContracts } from "./dart/contracts.ts";

export const DART_FILE = fileURLToPath(
  new URL("../../../mobile/kit/lib/src/contracts.g.dart", import.meta.url),
);

if (import.meta.main) writeFileSync(DART_FILE, dartContracts());
