/** شركة نظامها يتصل بنا: يقرأ ما سلّمناها، ويرسل ما حدث له. أخباره تمر من طريق غيرها نفسه */
import {
  type ApiCarrierParcels,
  type ApiCarrierResults,
  type ApiCarrierStatement,
  type ApiCarrierUpdate,
  type apiCarrierParcelsQuery,
  type apiCarrierStatementBody,
  GOVERNORATES,
  whyDiffersToThem,
} from "@dahab/shared";
import { and, asc, desc, eq, gt, inArray } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../../../db/client.ts";
import { areas, carrierParcels, carriers, shipments } from "../../../db/schema/index.ts";
import type { RequestMeta } from "../../../lib/actor.ts";
import type { Member } from "../../../lib/member.ts";
import { pageOf } from "../../../lib/page.ts";
import { ApiProblem } from "../../public-api/api-problem.ts";
import {
  type CarrierRecord,
  carrierOf,
  lockParcel,
  saveCarrier,
  saveParcel,
  saveTheirNumber,
  waitForOrderOf,
} from "../carrier-file.ts";
import type { NewsReader } from "../carrier-news.ts";
import { start } from "../reconciliation/reconciliation.service.ts";
import { fileOf, rowsOf } from "../reconciliation/reconciliation-view.ts";

const PARCELS = 100;
/** ما اختلف في كشف واحد كله. حده حد الكشف وحد الفترة */
const ALL_ROWS = 25_000;
type Result = ApiCarrierResults["items"][number];

export class TheirLink {
  readonly #db: Db;
  readonly #news: NewsReader;

  constructor(db: Db, news: NewsReader) {
    this.#db = db;
    this.#news = news;
  }

  parcels(
    member: Member,
    { state, cursor }: z.output<typeof apiCarrierParcelsQuery>,
  ): Promise<ApiCarrierParcels> {
    return this.#db.asSystem(async (tx) => {
      const { merchantId } = await companyOf(tx, member);
      const statuses = { waiting: ["given"], with_you: ["held"] } as const;
      const rows = await tx
        .select({ parcel: carrierParcels, row: shipments, areaName: areas.name })
        .from(carrierParcels)
        .innerJoin(shipments, eq(shipments.id, carrierParcels.shipmentId))
        .leftJoin(areas, eq(areas.id, shipments.areaId))
        .where(
          and(
            eq(carrierParcels.carrierId, merchantId),
            inArray(carrierParcels.status, state ? [...statuses[state]] : ["given", "held"]),
            cursor ? gt(carrierParcels.id, cursor) : undefined,
          ),
        )
        .orderBy(asc(carrierParcels.id))
        .limit(PARCELS + 1);
      const { items, nextCursor } = pageOf(rows, ({ parcel }) => parcel.id, PARCELS);
      return { next: nextCursor, items: items.map(viewOf) };
    });
  }

  /** كل خبر في معاملته: خبر لا يصح لا يوقف ما بعده، وترتيبها كما أرسلتها */
  async hear(member: Member, updates: readonly ApiCarrierUpdate[]): Promise<ApiCarrierResults> {
    const carrier = await this.#db.asSystem((tx) => companyOf(tx, member));
    const items: Result[] = [];
    for (const update of updates) {
      const said = await this.#db.asSystem((tx) => this.#hearOne(tx, carrier, update));
      items.push({ id: update.id, ...said });
    }
    await this.#db.asSystem((tx) =>
      saveCarrier(tx, carrier.merchantId, { heardAt: new Date(), linkError: null }),
    );
    return { items };
  }

  /** كشفها لفترة، ترسله قبل التسوية. يعود ما لا يتطابق وسببه، ولا يتغير شيء عندنا */
  statement(
    member: Member,
    { id: requestId, from, to, covers, items }: z.output<typeof apiCarrierStatementBody>,
    meta: RequestMeta,
  ): Promise<ApiCarrierStatement> {
    return this.#db.asSystem(async (tx) => {
      const carrier = await companyOf(tx, member);
      const { merchantId } = carrier;
      const { id } = await start(
        tx,
        carrier,
        {
          ...{ requestId, from, to, covers, source: "sent", fileName: null, meta },
          by: { id: null, name: carrier.name, signs: { actor: null, member, merchantId } },
        },
        items.map((one, index) => ({
          ...{ line: index + 1, number: one.number, theirNumber: one.your_number },
          ...{ state: one.status, cash: one.amount, fee: one.fee, day: one.date },
        })),
      );
      const { matched, different, missingHere, missingThere } = await fileOf(tx, id, false);
      const { items: rows } = await rowsOf(tx, id, { view: "waiting" }, ALL_ROWS);
      return {
        ...{ id, matched, different, missing_here: missingHere, missing_there: missingThere },
        differences: rows.flatMap(({ number, outcome, reasons }) =>
          outcome === "matched"
            ? []
            : [{ number, outcome, reasons: reasons.map((reason) => whyDiffersToThem(reason)) }],
        ),
      };
    });
  }

  async #hearOne(
    tx: Tx,
    carrier: CarrierRecord,
    { id, number, your_number: theirs, ...said }: ApiCarrierUpdate,
  ): Promise<Omit<Result, "id">> {
    // ما في القائمة ولم يخرج بعد كأنه غير موجود، فلا يُحفظ خبره ويعيده نظامها بعد التسليم
    const [parcel] = await tx
      .select({ id: carrierParcels.id, shipmentId: shipments.id, number: carrierParcels.number })
      .from(carrierParcels)
      .innerJoin(shipments, eq(shipments.id, carrierParcels.shipmentId))
      .where(
        and(
          eq(shipments.number, number),
          eq(carrierParcels.carrierId, carrier.merchantId),
          inArray(carrierParcels.status, ["given", "held", "ended"]),
        ),
      )
      .orderBy(desc(carrierParcels.id))
      .limit(1);
    if (!parcel) return { result: "not_found", message: null };
    await waitForOrderOf(tx, parcel.id);
    await lockParcel(tx, parcel.id);
    if (theirs !== null && theirs !== parcel.number) {
      await saveTheirNumber(tx, parcel.shipmentId, theirs);
      await saveParcel(tx, parcel.id, { number: theirs });
    }
    const outcome = await this.#news.hear(tx, carrier, parcel.id, {
      ...{ externalId: id, code: said.status, saidAt: new Date(said.at), note: said.note },
      ...{ amount: said.amount, postponedTo: said.postponed_to },
    });
    if (!outcome) return { result: "repeated", message: null };
    const { status, problem } = outcome;
    return { result: status === "early" ? "not_found" : status, message: problem };
  }
}

/** حساب شركة اتفقنا أن نظامها يتصل بنا. بعد إيقافها عن الجديد تكمل ما عندها */
async function companyOf(tx: Tx, { merchantId }: Member): Promise<CarrierRecord> {
  const [row] = await tx
    .select({ link: carriers.link, startedAt: carriers.startedAt })
    .from(carriers)
    .where(eq(carriers.merchantId, merchantId));
  if (row?.link !== "theirs" || row.startedAt === null)
    throw new ApiProblem(403, "key_not_allowed");
  return carrierOf(tx, merchantId);
}

function viewOf({
  parcel,
  row,
  areaName,
}: {
  parcel: typeof carrierParcels.$inferSelect;
  row: typeof shipments.$inferSelect;
  areaName: string | null;
}): ApiCarrierParcels["items"][number] {
  return {
    ...{ number: row.number, your_number: parcel.number },
    state: parcel.status === "held" ? "with_you" : "waiting",
    ...{ name: row.recipientName, phone: row.recipientPhone, phone2: row.recipientPhone2 },
    ...{ province: GOVERNORATES[row.governorate], area: areaName, address: row.address },
    ...{ cod_amount: row.codAmount, pieces: row.pieces, description: row.description },
    ...{ notes: row.notes, allow_open: row.allowOpen, return_it: row.returnDecidedAt !== null },
  };
}
