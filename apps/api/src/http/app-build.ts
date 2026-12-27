/** نسخة قديمة من تطبيق الهاتف قد تسجل مالاً بقاعدة تغيّرت، فتُرد قبل أن تصل إلى أي مسار */
import type { FastifyRequest } from "fastify";
import type { Config } from "../config.ts";
import { AppError } from "../lib/errors.ts";

type Builds = Pick<Config, "APP_OLDEST" | "APP_NEWEST" | "APP_URL">;

/** ما يعرفه التطبيق من أول اتصال: هل يكمل، وهل توجد أحدث منه، ومن أين */
export const appBuilds = ({ APP_OLDEST: oldest, APP_NEWEST: newest, APP_URL }: Builds) => ({
  oldest,
  newest: Math.max(oldest, newest),
  url: APP_URL ?? null,
});

/** لوحة التحكم وأنظمة التجار لا ترسل رقماً، فلا يعنيها. وفحص السيرفر يبقى مفتوحاً، ففيه عنوان الجديدة */
export const refuseOldApp =
  ({ APP_OLDEST: oldest }: Builds) =>
  async (request: FastifyRequest): Promise<void> => {
    const build = Number(request.headers["x-app-build"] ?? oldest);
    if (build >= oldest || request.url === "/api/health") return;
    throw new AppError(426, "app_too_old", "هذه نسخة قديمة من التطبيق. حدّثه ثم أكمل");
  };
