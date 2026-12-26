/** ربط الصورة بما صُورت له. من يرى التذكرة أو القضية يرى صورها، والقاعدة تفحص ذلك */
import { type EvidencePhoto, PHOTO_LIMITS, type Photo } from "@dahab/shared";
import { and, asc, eq, gt, inArray, isNotNull, isNull, min, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { photoLinks, photos, tickets } from "../../db/schema/index.ts";
import { invalidField } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";

/** صور أرسلها هو، ولم تُربط بطلب آخر. إعادة إرسال الطلب نفسه لا تغير شيئاً */
export async function attachPhotos(
  tx: Tx,
  member: Member,
  ticketId: number,
  photoIds: readonly number[],
): Promise<void> {
  if (photoIds.length === 0) return;
  const ids = [...new Set(photoIds)];
  await elevated(tx, async () => {
    const isFresh = gt(
      photos.sentAt,
      sql`now() - make_interval(days => ${PHOTO_LIMITS.unusedDays})`,
    );
    // القفل قبل فحص الربط، فلا تدخل الصورة نفسها في طلبين معاً
    const his = await tx
      .select({ id: photos.id, isFresh: sql<boolean>`${isFresh}` })
      .from(photos)
      .where(and(inArray(photos.id, ids), eq(photos.memberId, member.id), isNull(photos.removedAt)))
      .orderBy(asc(photos.id))
      .for("update");
    const links = await tx
      .select({ photoId: photoLinks.photoId, ticketId: photoLinks.ticketId })
      .from(photoLinks)
      .where(and(inArray(photoLinks.photoId, ids), isNotNull(photoLinks.ticketId)));
    if (links.some((link) => link.ticketId !== ticketId)) {
      throw invalidField("photoIds", "هذه الصور وصلت مع طلب آخر. صوّر هذه الشحنة وحدها");
    }
    const linked = new Set(links.map(({ photoId }) => photoId));
    const usable = his.filter(({ id, isFresh }) => isFresh || linked.has(id));
    if (usable.length !== ids.length) {
      throw invalidField("photoIds", "انتهت مدة هذه الصور. صوّرها من جديد");
    }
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

type PhotosOwner = { ticketId: number } | { caseId: number };

export const photosOf = async (tx: Tx, of: PhotosOwner): Promise<Photo[]> =>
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

/** لموظفنا: ومعها إن كان ملفها نفسه وصل مع طلب آخر */
export async function evidenceOf(tx: Tx, of: PhotosOwner): Promise<EvidencePhoto[]> {
  const shown = await photosOf(tx, of);
  const others = await otherTicketsOf(tx, of, shown);
  return shown.map((photo) => ({ ...photo, alsoInTicket: others.get(photo.id) ?? null }));
}

/** الأقدم لكل صورة. الطلب الآخر قد يكون في فرع لا يراه، فلا يصله منه إلا رقمه */
async function otherTicketsOf(tx: Tx, of: PhotosOwner, shown: Photo[]) {
  if (shown.length === 0) return new Map<number, number>();
  const twin = alias(photos, "twin");
  const isOther =
    "ticketId" in of
      ? ne(tickets.id, of.ticketId)
      : sql`${tickets.caseId} is distinct from ${of.caseId}`;
  const rows = await elevated(tx, () =>
    tx
      .select({ photoId: photos.id, ticketId: min(tickets.id) })
      .from(photos)
      .innerJoin(twin, and(eq(twin.merchantId, photos.merchantId), eq(twin.hash, photos.hash)))
      .innerJoin(photoLinks, eq(photoLinks.photoId, twin.id))
      .innerJoin(tickets, and(eq(tickets.id, photoLinks.ticketId), isOther))
      .where(
        inArray(
          photos.id,
          shown.map(({ id }) => id),
        ),
      )
      .groupBy(photos.id),
  );
  return new Map(rows.map(({ photoId, ticketId }) => [photoId, ticketId ?? 0]));
}

export const photoOf = (row: { id: number; takenAt: Date | null; sentAt: Date }): Photo => ({
  id: row.id,
  takenAt: row.takenAt?.toISOString() ?? null,
  sentAt: row.sentAt.toISOString(),
});
