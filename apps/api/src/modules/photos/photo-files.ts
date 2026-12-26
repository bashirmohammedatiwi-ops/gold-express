/** حفظ ملف صورة وصل، لأي شاشة أرسلته */
import { createHash } from "node:crypto";
import { PHOTO_LIMITS } from "@dahab/shared";
import { and, eq, gt, type SQL, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { photos } from "../../db/schema/index.ts";
import { AppError } from "../../lib/errors.ts";
import type { FileStore } from "../../lib/file-store.ts";
import { preparePhoto } from "./photo-image.ts";

export const photoHash = (sent: Buffer): string => createHash("sha256").update(sent).digest("hex");

/** ينادى خارج المعاملة: التصغير يأخذ وقتاً، ولا نحجز له اتصالاً بالقاعدة */
export async function keepPhoto(store: FileStore, sent: Buffer) {
  const { full, small, ...size } = await preparePhoto(sent);
  return {
    ...size,
    storedAs: await store.save(full),
    smallAs: await store.save(small),
    bytes: full.length + small.length,
  };
}

/** آخر 24 ساعة */
export const isRecent = gt(photos.sentAt, sql`now() - interval '24 hours'`);

export async function assertRoom(tx: Tx, his: SQL | undefined, limit: number): Promise<void> {
  if ((await tx.$count(photos, and(his, isRecent))) < limit) return;
  throw new AppError(429, "many_photos", `أرسلت ${limit} صورة اليوم. اتصل بنا`);
}
export const assertCourierRoom = (tx: Tx, userId: string) =>
  assertRoom(tx, eq(photos.userId, userId), PHOTO_LIMITS.perCourierDay);
