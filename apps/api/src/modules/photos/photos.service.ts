/** استلام الصور وفتحها */
import { createHash } from "node:crypto";
import { can, PHOTO_LIMITS, type Photo, type PhotoSize } from "@dahab/shared";
import { and, eq, exists, gt, isNotNull, isNull, or, type SQL, sql } from "drizzle-orm";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { cases, photoLinks, photos, tickets } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import type { FileStore } from "../../lib/file-store.ts";
import type { Member } from "../../lib/member.ts";
import { casesInScope } from "../cases/case-rules.ts";
import { ticketsInScope } from "../tickets/ticket-rules.ts";
import { preparePhoto } from "./photo-image.ts";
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
    const hash = createHash("sha256").update(sent).digest("hex");
    // قبل التصغير أيضاً: من تجاوز حده لا يشغل السيرفر بصور كبيرة
    const before = await this.#db.asMember(member, async (tx) => {
      const known = await sentToday(tx, member, hash);
      if (!known) await assertRoom(tx, member);
      return known;
    });
    if (before) return photoOf(before);
    // خارج المعاملة: التصغير يأخذ وقتاً، ولا نحجز له اتصالاً بالقاعدة
    const { full, small, ...size } = await preparePhoto(sent);
    return this.#db.asMember(member, async (tx) => {
      // صوره واحدة بعد أخرى، فلا يتجاوز الحد اثنتان معاً
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext('own_photos'), ${member.id}::int)`,
      );
      const known = await sentToday(tx, member, hash);
      if (known) return photoOf(known);
      await assertRoom(tx, member);
      const [row] = await tx
        .insert(photos)
        .values({
          ...{ merchantId: member.merchantId, memberId: member.id, hash, ...size },
          storedAs: await this.#store.save(full),
          smallAs: await this.#store.save(small),
          bytes: full.length + small.length,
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

function opensFor(tx: Tx, actor: Actor): SQL {
  const seesTickets = can(actor, "tickets.work") || can(actor, "audit.read");
  return exists(
    tx
      .select({ id: photoLinks.id })
      .from(photoLinks)
      .leftJoin(tickets, eq(tickets.id, photoLinks.ticketId))
      .leftJoin(cases, eq(cases.id, photoLinks.caseId))
      .where(
        and(
          eq(photoLinks.photoId, photos.id),
          or(
            seesTickets ? and(isNotNull(tickets.id), ticketsInScope(actor)) : undefined,
            can(actor, "shipments.read")
              ? and(isNotNull(cases.id), casesInScope(actor))
              : undefined,
          ),
        ),
      ),
  );
}

const today = (member: Member) =>
  and(eq(photos.memberId, member.id), gt(photos.sentAt, sql`now() - interval '24 hours'`));

/** أُرسلت مرتين لأن الاتصال انقطع، أو اختارها مرتين */
async function sentToday(tx: Tx, member: Member, hash: string) {
  const [row] = await tx
    .select()
    .from(photos)
    .where(and(today(member), eq(photos.hash, hash)))
    .limit(1);
  return row;
}

async function assertRoom(tx: Tx, member: Member): Promise<void> {
  if ((await tx.$count(photos, today(member))) < PHOTO_LIMITS.perDay) return;
  throw new AppError(429, "many_photos", `أرسلت ${PHOTO_LIMITS.perDay} صورة اليوم. اتصل بنا`);
}
