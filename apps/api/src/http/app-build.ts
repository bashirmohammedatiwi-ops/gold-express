/** نسخة قديمة من تطبيق الهاتف قد تسجل مالاً بقاعدة تغيّرت، فتُرد قبل أن تصل إلى أي مسار */
import type { FastifyRequest } from "fastify";
import type { Config } from "../config.ts";
import { AppError } from "../lib/errors.ts";

/**
 * ترتفع في الالتزام الذي يغيّر ما تعتمد عليه نسخة منشورة، فتقف القديمة مع نشر السيرفر ولو نُسي
 * APP_OLDEST. و`test/app-contract.test.ts` يرفض تغييراً كهذا قبل أن ترتفع
 */
export const OLDEST_APP_BUILD = 1;

type Builds = Pick<Config, "APP_OLDEST" | "APP_NEWEST" | "APP_URL">;

/** ما يعرفه التطبيق من أول اتصال: هل يكمل، وهل توجد أحدث منه، ومن أين */
export const appBuilds = ({ APP_OLDEST, APP_NEWEST, APP_URL }: Builds) => {
  const oldest = Math.max(APP_OLDEST, OLDEST_APP_BUILD);
  return { oldest, newest: Math.max(oldest, APP_NEWEST), url: APP_URL ?? null };
};

/** لوحة التحكم وأنظمة التجار لا ترسل رقماً، فلا يعنيها. وفحص السيرفر يبقى مفتوحاً، ففيه عنوان الجديدة */
export const refuseOldApp = (config: Builds) => {
  const { oldest } = appBuilds(config);
  return async (request: FastifyRequest): Promise<void> => {
    const build = Number(request.headers["x-app-build"] ?? oldest);
    if (build >= oldest || request.url === "/api/health") return;
    throw new AppError(426, "app_too_old", "هذه نسخة قديمة من التطبيق. حدّثه ثم أكمل");
  };
};
