/** استلام الصور وفتحها */
import { can, OPENING_STAFF, PHOTO_LIMITS, type Photo, type PhotoSize } from "@dahab/shared";
import { and, eq, exists, isNotNull, isNull, or, type SQL, sql } from "drizzle-orm";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import {
  cases,
  openingStatements,
  openings,
  photoLinks,
  photos,
  shipmentPhotos,
  shipments,
  tickets,
} from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import type { FileStore } from "../../lib/file-store.ts";
import type { Member } from "../../lib/member.ts";
import { inBranches, shipmentsInScope } from "../../lib/scope.ts";
import { casesInScope } from "../cases/case-rules.ts";
import { ticketsInScope } from "../tickets/ticket-rules.ts";
import { assertRoom, isRecent, keepPhoto, photoHash } from "./photo-files.ts";
import { photoOf } from "./photo-links.ts";

/** ساعة الهاتف قد تسبق ساعتنا */
const readTakenAt = (takenAt: string | undefined): Date | null => {
  if (takenAt === undefined) return null;
  return new Date(Math.min(Date.parse(takenAt), Date.now()));
};

export class PhotosService {
  readonly #db: Db;
  readonly #store: FileStore;

  constructor(db: Db, store: FileStore) {
    this.#db = db;
    this.#store = store;
  }

  async receive(member: Member, sent: Buffer, takenAt: string | undefined): Promise<Photo> {
    const hash = photoHash(sent);
    // قبل التصغير أيضاً: من تجاوز حده لا يشغل السيرفر بصور كبيرة
    const before = await this.#db.asMember(member, async (tx) => {
      const known = await sentToday(tx, member, hash);
      if (!known) await assertRoom(tx, isBy(member), PHOTO_LIMITS.perDay);
      return known;
    });
    if (before) return photoOf(before);
    const files = await keepPhoto(this.#store, sent);
    return this.#db.asMember(member, async (tx) => {
      // صوره واحدة بعد أخرى، فلا يتجاوز الحد اثنتان معاً
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext('own_photos'), ${member.id}::int)`,
      );
      const known = await sentToday(tx, member, hash);
      if (known) return photoOf(known);
      await assertRoom(tx, isBy(member), PHOTO_LIMITS.perDay);
      const [row] = await tx
        .insert(photos)
        .values({
          ...{ merchantId: member.merchantId, memberId: member.id, hash, ...files },
          takenAt: readTakenAt(takenAt),
        })
        .returning();
      return photoOf(onlyRow(row ? [row] : []));
    });
  }

  openForMember(member: Member, id: number, size: PhotoSize): Promise<Buffer> {
    return this.#open(
      this.#db.asMember(member, (tx) => find(tx, id)),
      size,
    );
  }

  /** القاعدة تحصره بفروعه، وهنا بما يفتحه عمله: التذاكر للدعم والمدقق، والقضايا لمن يرى الشحنات */
  openForStaff(actor: Actor, id: number, size: PhotoSize): Promise<Buffer> {
    return this.#open(
      this.#db.asActor(actor, (tx) => find(tx, id, opensFor(tx, actor))),
      size,
    );
  }

  async #open(finding: ReturnType<typeof find>, size: PhotoSize): Promise<Buffer> {
    const { storedAs, smallAs } = await finding;
    return this.#store.read(size === "small" ? smallAs : storedAs);
  }
}

/** القاعدة تخفي ما لا يحق له، فكأنه غير موجود */
async function find(tx: Tx, id: number, where?: SQL) {
  const [row] = await tx
    .select({ storedAs: photos.storedAs, smallAs: photos.smallAs })
    .from(photos)
    .where(and(eq(photos.id, id), isNull(photos.removedAt), where));
  if (!row) throw notFound("الصورة");
  return row;
}

function opensFor(tx: Tx, actor: Actor): SQL | undefined {
  const seesTickets = can(actor, "tickets.work") || can(actor, "audit.read");
  const seesShipments = can(actor, "shipments.read");
  const inCase = tx
    .select({ id: photoLinks.id })
    .from(photoLinks)
    .leftJoin(tickets, eq(tickets.id, photoLinks.ticketId))
    .leftJoin(cases, eq(cases.id, photoLinks.caseId))
    .where(
      and(
        eq(photoLinks.photoId, photos.id),
        or(
          seesTickets ? and(isNotNull(tickets.id), ticketsInScope(actor)) : undefined,
          seesShipments ? and(isNotNull(cases.id), casesInScope(actor)) : undefined,
        ),
      ),
    );
  const atDoor = tx
    .select({ id: shipmentPhotos.id })
    .from(shipmentPhotos)
    .innerJoin(shipments, eq(shipments.id, shipmentPhotos.shipmentId))
    .where(and(eq(shipmentPhotos.photoId, photos.id), shipmentsInScope(actor)));
  const onPaper = tx
    .select({ id: openings.id })
    .from(openingStatements)
    .innerJoin(openings, eq(openings.id, openingStatements.openingId))
    .where(
      and(eq(openingStatements.paperPhotoId, photos.id), inBranches(actor, openings.branchId)),
    );
  return or(
    exists(inCase),
    seesShipments ? exists(atDoor) : undefined,
    OPENING_STAFF.some((permission) => can(actor, permission)) ? exists(onPaper) : undefined,
  );
}

const isBy = ({ id }: Member) => eq(photos.memberId, id);

/** أُرسلت مرتين لأن الاتصال انقطع، أو اختارها مرتين */
async function sentToday(tx: Tx, member: Member, hash: string) {
  const [row] = await tx
    .select()
    .from(photos)
    .where(and(isBy(member), isRecent, eq(photos.hash, hash)))
    .limit(1);
  return row;
}
