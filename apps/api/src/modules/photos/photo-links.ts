/** ربط الصورة بما صُورت له. من يرى التذكرة أو القضية يرى صورها، والقاعدة تفحص ذلك */
import { PHOTO_LIMITS, type Photo } from "@dahab/shared";
import { and, asc, eq, exists, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { photoLinks, photos, tickets } from "../../db/schema/index.ts";
import { invalidField } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";

/** صور أرسلها هو. وما ربطه من قبل يبقى مربوطاً مرة واحدة */
export async function attachPhotos(
  tx: Tx,
  member: Member,
  ticketId: number,
  photoIds: readonly number[],
): Promise<void> {
  if (photoIds.length === 0) return;
  const ids = [...new Set(photoIds)];
  await elevated(tx, async () => {
    const isUsed = exists(
      tx.select({ id: photoLinks.id }).from(photoLinks).where(eq(photoLinks.photoId, photos.id)),
    );
    const isFresh = gt(
      photos.sentAt,
      sql`now() - make_interval(days => ${PHOTO_LIMITS.unusedDays})`,
    );
    const his = await tx.$count(
      photos,
      and(
        inArray(photos.id, ids),
        eq(photos.memberId, member.id),
        isNull(photos.removedAt),
        or(isUsed, isFresh),
      ),
    );
    if (his !== ids.length) throw invalidField("photoIds", "انتهت مدة هذه الصور. صوّرها من جديد");
    const { caseId } = onlyRow(
      await tx.select({ caseId: tickets.caseId }).from(tickets).where(eq(tickets.id, ticketId)),
    );
    await tx
      .insert(photoLinks)
      .values(ids.map((photoId) => ({ photoId, ticketId })))
      .onConflictDoNothing();
    if (caseId !== null) await sharePhotosWithCase(tx, ticketId, caseId);
  });
}

/** من يعمل على القضية قد لا يرى التذكرة، فهي في فرع التاجر */
export async function sharePhotosWithCase(tx: Tx, ticketId: number, caseId: number): Promise<void> {
  const linked = await tx
    .select({ photoId: photoLinks.photoId })
    .from(photoLinks)
    .where(eq(photoLinks.ticketId, ticketId));
  if (linked.length === 0) return;
  await tx
    .insert(photoLinks)
    .values(linked.map(({ photoId }) => ({ photoId, caseId })))
    .onConflictDoNothing();
}

export const photosOf = async (
  tx: Tx,
  of: { ticketId: number } | { caseId: number },
): Promise<Photo[]> =>
  (
    await tx
      .select({ id: photos.id, takenAt: photos.takenAt, sentAt: photos.sentAt })
      .from(photos)
      .innerJoin(photoLinks, eq(photoLinks.photoId, photos.id))
      .where(
        and(
          "ticketId" in of
            ? eq(photoLinks.ticketId, of.ticketId)
            : eq(photoLinks.caseId, of.caseId),
          isNull(photos.removedAt),
        ),
      )
      .orderBy(asc(photos.id))
  ).map(photoOf);

export const photoOf = (row: { id: number; takenAt: Date | null; sentAt: Date }): Photo => ({
  id: row.id,
  takenAt: row.takenAt?.toISOString() ?? null,
  sentAt: row.sentAt.toISOString(),
});
