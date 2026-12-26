/** ورقة وقّعها التاجر في الفرع بدل جوابه من تطبيقه: رقمها وصورتها، ولا يسجّلها من كتب المبلغ */
import type { Photo } from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { merchants, openingPapers, photos } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { forbidden, invalidField } from "../../lib/errors.ts";
import type { FileStore } from "../../lib/file-store.ts";
import { uploadersOf } from "../openings/opening-store.ts";
import { keepPhoto, photoHash } from "../photos/photo-files.ts";
import { photoOf } from "../photos/photo-links.ts";

export interface SentPaper {
  number: string;
  photo: Buffer;
}
interface KeptPaper {
  number: string;
  hash: string;
  files: Awaited<ReturnType<typeof keepPhoto>>;
}
interface About {
  openingId: number;
  branchId: number;
  merchantId: number;
}

/** الرفض قبل أن نصغّر الصورة ونحفظها، ثم يُعاد الفحص مع التسجيل */
export async function receivePaper<T>(
  store: FileStore,
  { number, photo }: SentPaper,
  steps: { check: (hash: string) => Promise<void>; record: (kept: KeptPaper) => Promise<T> },
): Promise<T> {
  const hash = photoHash(photo);
  await steps.check(hash);
  return steps.record({ number, hash, files: await keepPhoto(store, photo) });
}

export async function assertNotUploader(tx: Tx, actor: Actor, openingId: number): Promise<void> {
  if ((await uploadersOf(tx, openingId)).includes(actor.id)) {
    throw forbidden("رفعت ملفات هذا الفرع، فيفعلها غيرك");
  }
}

/** صورة واحدة لورقة واحدة. يُنادى بصلاحية النظام */
export async function assertNewPhoto(tx: Tx, hash: string): Promise<void> {
  const [used] = await tx
    .select({ number: openingPapers.number, name: merchants.name })
    .from(openingPapers)
    .innerJoin(merchants, eq(merchants.id, openingPapers.merchantId))
    .where(eq(openingPapers.hash, hash));
  if (used) {
    throw invalidField("photo", `هذه الصورة مرفقة مع الورقة ${used.number} من ${used.name}`);
  }
}

export async function savePaper(
  tx: Tx,
  actor: Actor,
  { number, hash, files }: KeptPaper,
  about: About,
): Promise<number> {
  const { id: photoId } = onlyRow(
    await tx
      .insert(photos)
      .values({ ...files, hash, merchantId: about.merchantId, userId: actor.id })
      .returning({ id: photos.id }),
  );
  const [paper] = await tx
    .insert(openingPapers)
    .values({ ...about, number, hash, photoId, recordedBy: actor.id })
    .onConflictDoNothing({ target: openingPapers.hash })
    .returning({ id: openingPapers.id });
  // أُرسلت الصورة نفسها مع ورقة أخرى في اللحظة نفسها
  if (!paper) throw invalidField("photo", "هذه الصورة مرفقة مع ورقة أخرى");
  return paper.id;
}

/** تُقرأ مع كشفه أو طلبه */
export const PAPER = {
  ...{ number: openingPapers.number, id: photos.id },
  ...{ takenAt: photos.takenAt, sentAt: photos.sentAt },
};
type Signed = Record<"takenAt" | "sentAt", Date | null> & {
  number: string | null;
  id: number | null;
};
export function paperOf({ number, id, takenAt, sentAt }: Signed) {
  const photo: Photo | null = id && sentAt ? photoOf({ id, takenAt, sentAt }) : null;
  return { number, photo };
}

/** هل سجّل هذا الموظف ورقة هذا التاجر؟ */
export const hasRecorded = async (tx: Tx, actor: Actor, paperId: number | null) =>
  paperId !== null &&
  (await elevated(tx, () =>
    tx.$count(
      openingPapers,
      and(eq(openingPapers.id, paperId), eq(openingPapers.recordedBy, actor.id)),
    ),
  )) > 0;
