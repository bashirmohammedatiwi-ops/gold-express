/**
 * ما تسجله الشركة من بوابتها: استلمت، وسلّمت، وتعذر، وأعادت، وصورة الإثبات. يمر من طريق خبر
 * شركة مربوطة نفسه، فيُحفظ كما قيل ويُترجم ويُطبق بالقواعد نفسها.
 */
import { randomUUID } from "node:crypto";
import {
  codeOfSaying,
  FAILURE_REASONS,
  PHOTO_LIMITS,
  PORTAL_SAYINGS,
  type PortalParcelFile,
  type PortalReceived,
  type PortalSaid,
  type PortalSentBack,
  type portalSayBody,
  sayingsAt,
} from "@dahab/shared";
import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  carrierUpdates,
  photos,
  carrierPortalParcels as seen,
  shipmentPhotos,
  shipments,
} from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { type AuditEvent, writeAudit } from "../../lib/audit.ts";
import { type CarrierUser, tellsHere } from "../../lib/carrier-user.ts";
import { AppError, forbidden } from "../../lib/errors.ts";
import type { FileStore } from "../../lib/file-store.ts";
import {
  carrierOf,
  lockParcel,
  saveCarrier,
  waitForOrderOf,
  waitForOrdersOf,
} from "../carriers/carrier-file.ts";
import type { NewsReader } from "../carriers/carrier-news.ts";
import { assertRoom, keepPhoto, photoHash } from "../photos/photo-files.ts";
import {
  heldOf,
  parcelFile,
  parcelRow,
  refusalOf,
  takesPhoto,
  whyNotBack,
} from "./portal-parcels.ts";

export class PortalWork {
  readonly #db: Db;
  readonly #news: NewsReader;
  readonly #photos: FileStore;

  constructor(db: Db, news: NewsReader, photoStore: FileStore) {
    this.#db = db;
    this.#news = news;
    this.#photos = photoStore;
  }

  /** عدّها وأكدها. ما أكده غيره قبله لا يُرفض، فالضغط مرتين لا يضر */
  receive(
    user: CarrierUser,
    numbers: readonly string[],
    meta: RequestMeta,
  ): Promise<PortalReceived> {
    assertTells(user);
    return this.#db.asCarrier(user, async (tx) => {
      // بترتيب واحد دائماً، فلا ينتظر اثنان أحدهما الآخر
      const found = await tx
        .select({ id: seen.id, number: seen.number, place: seen.place })
        .from(seen)
        .where(inArray(seen.number, [...numbers]))
        .orderBy(asc(seen.id));
      const refused = numbers
        .filter((number) => found.every((row) => row.number !== number))
        .map((number) => ({ number, message: "ليست في ما سلّمناكم" }));
      const waiting = found.filter(({ place }) => place === "waiting");
      const unheard = await elevated(tx, () => this.#hearAll(tx, user, waiting, "received"));
      const done = waiting.length - unheard.length;
      if (done > 0) {
        await this.#log(tx, user, meta, "carrier.parcels_received", {
          entity: { id: user.carrierId, label: user.carrierName },
          after: { count: done },
        });
      }
      return { received: found.length - unheard.length, refused: [...refused, ...unheard] };
    });
  }

  /**
   * أعادوها إلى فرعنا دفعة واحدة. تبقى بعهدتهم حتى نمسحها، وما قالوه من قبل لا يُرفض ولا يُكتب
   * مرتين.
   */
  sendBack(
    user: CarrierUser,
    numbers: readonly string[],
    meta: RequestMeta,
  ): Promise<PortalSentBack> {
    assertTells(user);
    return this.#db.asCarrier(user, async (tx) => {
      const found = await heldOf(tx, numbers);
      const refused: PortalSentBack["refused"] = [];
      const going = new Map<number, { id: number; number: string }>();
      let known = 0;
      for (const number of new Set(numbers)) {
        const row = found.get(number);
        if (row?.place === "to_return") going.set(row.id, row);
        else if (row?.place === "on_way_back") known += 1;
        else refused.push({ number, message: whyNotBack(row) });
      }
      // بترتيب واحد دائماً، فلا ينتظر اثنان أحدهما الآخر
      const rows = [...going.values()].sort((one, other) => one.id - other.id);
      const unheard = await elevated(tx, () => this.#hearAll(tx, user, rows, "returned"));
      const done = rows.length - unheard.length;
      if (done > 0) {
        await this.#log(tx, user, meta, "carrier.parcels_sent_back", {
          entity: { id: user.carrierId, label: user.carrierName },
          after: { count: done },
        });
      }
      return { sentBack: done + known, refused: [...refused, ...unheard] };
    });
  }

  /** ما لم يُطبَّق منها. تغيّر حاله عندنا في اللحظة نفسها */
  async #hearAll(
    tx: Tx,
    user: CarrierUser,
    parcels: readonly { id: number; number: string }[],
    code: "received" | "returned",
  ): Promise<PortalReceived["refused"]> {
    if (parcels.length === 0) return [];
    const carrier = await carrierOf(tx, user.carrierId);
    const unheard: PortalReceived["refused"] = [];
    await waitForOrdersOf(
      tx,
      parcels.map(({ id }) => id),
    );
    for (const { id, number } of parcels) {
      const outcome = await this.#news.hear(tx, carrier, id, {
        ...{ externalId: `portal:${code}:${id}`, code, saidAt: new Date() },
        ...{ amount: null, postponedTo: null, note: null, byName: user.fullName },
      });
      if (outcome?.status === "refused") unheard.push({ number, message: refusalOf(code) });
    }
    await saveCarrier(tx, user.carrierId, { heardAt: new Date(), linkError: null });
    return unheard;
  }

  say(
    user: CarrierUser,
    number: string,
    { requestId, saying, reason, ...said }: z.output<typeof portalSayBody>,
    meta: RequestMeta,
  ): Promise<PortalSaid> {
    assertTells(user);
    return this.#db.asCarrier(user, async (tx) => {
      const { id } = await parcelRow(tx, number);
      await waitForOrderOf(tx, id);
      await lockParcel(tx, id);
      const externalId = `portal:${requestId}`;
      const before = await saidBefore(tx, user, externalId);
      if (!before) {
        // بعد القفل: ما رآه قبل لحظة قد يكون غيّره زميله
        const row = await parcelRow(tx, number);
        if (!sayingsAt(row.place, row).includes(saying)) throw changedMeanwhile();
        await elevated(tx, async () => {
          const carrier = await carrierOf(tx, user.carrierId);
          const code = codeOfSaying(saying, reason);
          const byName = user.fullName;
          await this.#news.hear(tx, carrier, id, {
            ...{ externalId, code, saidAt: new Date(), byName, ...said },
          });
          await saveCarrier(tx, user.carrierId, { heardAt: new Date(), linkError: null });
        });
        await this.#log(tx, user, meta, "carrier.said", {
          entity: { id: number, label: number },
          after: {
            ...{ said: PORTAL_SAYINGS[saying], reason: reason && FAILURE_REASONS[reason] },
            ...{ amount: said.amount, postponedTo: said.postponedTo, note: said.note },
          },
        });
      }
      const now = before ?? (await saidBefore(tx, user, externalId));
      return {
        parcel: await parcelFile(tx, user, number),
        message: now?.status === "refused" ? refusalOf(saying) : null,
      };
    });
  }

  /** الصورة نفسها مرتين صورة واحدة، فإعادة الإرسال بعد انقطاع لا تضر */
  async addPhoto(
    user: CarrierUser,
    number: string,
    bytes: Buffer,
    meta: RequestMeta,
  ): Promise<PortalParcelFile> {
    assertTells(user);
    const hash = photoHash(bytes);
    const isKnown = await this.#db.asCarrier(user, (tx) => photoPlace(tx, user, number, hash));
    // التصغير خارج المعاملة، فلا نحجز له اتصالاً بالقاعدة
    const files = isKnown ? null : await keepPhoto(this.#photos, bytes);
    return this.#db.asCarrier(user, async (tx) => {
      const { id, shipmentId } = await parcelRow(tx, number);
      await lockParcel(tx, id);
      if (files && !(await photoPlace(tx, user, number, hash))) {
        await elevated(tx, async () => {
          const { merchantId } = onlyRow(
            await tx
              .select({ merchantId: shipments.merchantId })
              .from(shipments)
              .where(eq(shipments.id, shipmentId)),
          );
          const photo = onlyRow(
            await tx
              .insert(photos)
              .values({ ...files, merchantId, hash, carrierUserId: user.id })
              .returning({ id: photos.id }),
          );
          await tx
            .insert(shipmentPhotos)
            .values({ id: randomUUID(), shipmentId, photoId: photo.id });
        });
        await this.#log(tx, user, meta, "carrier.photo_sent", {
          entity: { id: number, label: number },
        });
      }
      return parcelFile(tx, user, number);
    });
  }

  #log(
    tx: Tx,
    user: CarrierUser,
    meta: RequestMeta,
    action: AuditEvent["action"],
    about: Pick<AuditEvent, "entity" | "after">,
  ): Promise<void> {
    return elevated(tx, () =>
      writeAudit(tx, meta, {
        ...{ actor: null, carrierUser: user, merchantId: user.carrierId, action, ...about },
      }),
    );
  }
}

/** أخبار غيرها من نظامها أو من موظفنا، فلا يصل الخبر من طريقين */
function assertTells(user: CarrierUser): void {
  if (!tellsHere(user)) throw forbidden("شركتك تخبرنا من نظامها أو من موظفنا، فلا يُسجل من هنا");
}

const changedMeanwhile = () =>
  new AppError(409, "changed", "تغيّر حال الشحنة قبل أن تحفظ. راجعها ثم أعد المحاولة");

async function saidBefore(tx: Tx, { carrierId }: CarrierUser, externalId: string) {
  const [update] = await tx
    .select({ status: carrierUpdates.status })
    .from(carrierUpdates)
    .where(and(eq(carrierUpdates.carrierId, carrierId), eq(carrierUpdates.externalId, externalId)));
  return update ?? null;
}

/** true إذا وصلت هذه الصورة لهذه الشحنة من قبل. يرفض ما لا مكان له */
async function photoPlace(
  tx: Tx,
  user: CarrierUser,
  number: string,
  hash: string,
): Promise<boolean> {
  const row = await parcelRow(tx, number);
  return elevated(tx, async () => {
    const sent = await tx
      .select({ hash: photos.hash })
      .from(shipmentPhotos)
      .innerJoin(photos, eq(photos.id, shipmentPhotos.photoId))
      .where(and(eq(shipmentPhotos.shipmentId, row.shipmentId), isNotNull(photos.carrierUserId)));
    if (sent.some((photo) => photo.hash === hash)) return true;
    if (!takesPhoto(row)) {
      throw new AppError(409, "too_late", "تُرسل الصورة والشحنة عندكم، أو في يومها بعد أن تنتهي");
    }
    if (sent.length >= PHOTO_LIMITS.perVisit) {
      throw new AppError(409, "enough_photos", `تكفي ${PHOTO_LIMITS.perVisit} صور لكل شحنة`);
    }
    await assertRoom(tx, eq(photos.carrierUserId, user.id), PHOTO_LIMITS.perCourierDay);
    return false;
  });
}
