/**
 * خبر من الشركة عن شحنة عندها: يُحفظ كما وصل، ويُترجم، ويُطبق إن كان ممكناً. الخبر نفسه لا يُطبق
 * مرتين، وما لا نعرف معناه أو لا يمكن أن يحدث يبقى ظاهراً لمن يتابع ولا يغير شيئاً.
 */
import {
  addDays,
  type CarrierMeaning,
  type CarrierStatusMeaning,
  type CarrierUpdateStatus,
  isoDayOf,
  STATUS_LABELS,
} from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { carrierStatuses, carrierUpdates } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";
import { openCasesOf } from "../cases/shipment-cases.ts";
import type { CarrierSaid } from "../shipments/operation-effects.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { confirmParcel } from "./carrier-batch.ts";
import {
  type CarrierRecord,
  carrierOf,
  lockParcel,
  type ParcelRow,
  saveParcel,
} from "./carrier-file.ts";
import { lineOf, saveLine } from "./carrier-money.ts";

export interface CarrierNews {
  /** رقم الخبر عند الشركة، أو رقم طلب الموظف */
  externalId: string;
  code: string;
  saidAt: Date;
  /** ما قبضته كما تقول. null إذا لم تقل */
  amount: number | null;
  postponedTo: string | null;
  note: string | null;
}
type UpdateRow = typeof carrierUpdates.$inferSelect;
interface Outcome {
  status: CarrierUpdateStatus;
  problem: string | null;
}
interface About {
  carrier: CarrierRecord;
  parcel: ParcelRow;
  row: ShipmentRow;
  /** من سجله بعد أن سأل الشركة. null إذا وصل من نظامها */
  by: Actor | null;
}

const impossible = (why: string) => new AppError(409, "impossible", why);

export class NewsReader {
  readonly #operations: OperationsService;

  constructor(operations: OperationsService) {
    this.#operations = operations;
  }

  /** من نظامها. null إذا وصل هذا الخبر من قبل */
  async hear(
    tx: Tx,
    carrier: CarrierRecord,
    parcelId: number,
    news: CarrierNews,
  ): Promise<Outcome | null> {
    const meaning = await meaningOf(tx, carrier.merchantId, news.code);
    return this.#record(tx, { carrier, by: null }, parcelId, news, meaning);
  }

  /** قاله موظف بعد أن سألها. معناه معروف، فلا يمر على الترجمة */
  tell(
    tx: Tx,
    { carrier, by }: { carrier: CarrierRecord; by: Actor },
    parcelId: number,
    news: CarrierNews,
    meaning: CarrierStatusMeaning,
  ): Promise<Outcome | null> {
    return this.#record(tx, { carrier, by }, parcelId, news, meaning);
  }

  /** حُدد معنى حالة كانت مجهولة، فيُطبق خبر انتظرها. ما طُبق أو رآه أحد يبقى كما هو */
  async replay(tx: Tx, updateId: number): Promise<void> {
    const [seen] = await elevated(tx, () =>
      tx.select().from(carrierUpdates).where(eq(carrierUpdates.id, updateId)),
    );
    if (!seen) return;
    const carrier = await carrierOf(tx, seen.carrierId);
    const locked = await lockParcel(tx, seen.parcelId);
    const [update] = await elevated(tx, () =>
      tx.select().from(carrierUpdates).where(eq(carrierUpdates.id, updateId)),
    );
    if (update?.status !== "unknown" || update.seenAt) return;
    const meaning = await meaningOf(tx, carrier.merchantId, update.code);
    const outcome = await this.#apply(tx, { carrier, by: null, ...locked }, update, meaning);
    await saveOutcome(tx, updateId, outcome);
  }

  async #record(
    tx: Tx,
    from: Pick<About, "carrier" | "by">,
    parcelId: number,
    news: CarrierNews,
    meaning: CarrierStatusMeaning | null,
  ): Promise<Outcome | null> {
    const { parcel, row } = await lockParcel(tx, parcelId);
    const [saved] = await elevated(tx, () =>
      tx
        .insert(carrierUpdates)
        .values({
          ...news,
          ...{ carrierId: parcel.carrierId, parcelId, branchId: parcel.branchId },
          status: "applied",
        })
        .onConflictDoNothing()
        .returning(),
    );
    if (!saved) return null;
    const outcome = await this.#apply(tx, { ...from, parcel, row }, saved, meaning);
    await saveOutcome(tx, saved.id, outcome);
    await saveParcel(tx, parcelId, { heardAt: new Date(), askedAt: null, lastCode: news.code });
    return outcome;
  }

  async #apply(
    tx: Tx,
    about: About,
    update: UpdateRow,
    said: CarrierStatusMeaning | null,
  ): Promise<Outcome> {
    if (said === null) return { status: "unknown", problem: "لا نعرف معنى هذه الحالة" };
    if (said.meaning === "ignored") return { status: "ignored", problem: null };
    try {
      // خبر مرفوض لا يترك نصف أثره
      const isNew = await tx.transaction((inner) => this.#follow(inner, about, update, said));
      return { status: isNew ? "applied" : "ignored", problem: null };
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      return { status: "refused", problem: error.message };
    }
  }

  /** false إذا كان ما قالته معروفاً عندنا */
  async #follow(
    tx: Tx,
    { carrier, by, ...found }: About,
    update: UpdateRow,
    { meaning, reason }: CarrierStatusMeaning,
  ): Promise<boolean> {
    if (isKnown(found, meaning)) return false;
    let { row } = found;
    assertPossible(found, meaning, by);
    if (found.parcel.status === "given") {
      const { parcel } = found;
      row = await confirmParcel(tx, this.#operations, { carrier, parcel, row, by, name: null });
    }
    const said = sayingOf(row, update, meaning, reason);
    if (said === null) return true;
    if (said.type === "report_missing" && (await openCasesOf(tx, row.id, ["missing"])).length > 0) {
      return false;
    }
    const signer = by && { id: by.id, fullName: by.fullName };
    await this.#operations.carrierSaid(tx, signer, row, said, {
      note: update.note,
      happenedAt: update.saidAt,
    });
    if (meaning === "delivered") await compareAmount(tx, row, update.amount);
    if (meaning === "returned") {
      await saveParcel(tx, found.parcel.id, { saidReturnedAt: update.saidAt });
    }
    return true;
  }
}

const saveOutcome = (tx: Tx, id: number, outcome: Outcome) =>
  elevated(tx, () => tx.update(carrierUpdates).set(outcome).where(eq(carrierUpdates.id, id)));

async function meaningOf(tx: Tx, carrierId: number, code: string) {
  return elevated(tx, async (): Promise<CarrierStatusMeaning | null> => {
    await tx.insert(carrierStatuses).values({ carrierId, code }).onConflictDoNothing();
    const [known] = await tx
      .select()
      .from(carrierStatuses)
      .where(and(eq(carrierStatuses.carrierId, carrierId), eq(carrierStatuses.code, code)));
    return known?.meaning ? { meaning: known.meaning, reason: known.reason } : null;
  });
}

type Found = Pick<About, "parcel" | "row">;

/** سجلناه قبل أن تقوله: مسحنا الراجع بأيدينا، أو سُجل تسليمه بالهاتف */
const isKnown = ({ parcel, row }: Found, meaning: CarrierMeaning): boolean =>
  parcel.status === "ended" &&
  (row.status === "delivered"
    ? meaning === "delivered"
    : meaning === "returned" || meaning === "returning");

function assertPossible({ parcel, row }: Found, meaning: CarrierMeaning, by: Actor | null): void {
  if (parcel.status === "listed") throw impossible("لم نسلّمها إليها بعد");
  if (parcel.status === "removed") throw impossible("أُخرجت من قائمتها قبل التسليم");
  if (parcel.status === "ended") throw impossible(`انتهت عندنا: ${STATUS_LABELS[row.status]}`);
  if (parcel.saidReturnedAt && meaning !== "returned" && meaning !== "lost") {
    throw impossible("قالت من قبل إنها أعادتها إلينا");
  }
  // الموظف الذي سألها يعرف ما حدث، ونظامها قد يخلط بين خبرين
  if (row.returnDecidedAt && meaning === "delivered" && by === null) {
    throw impossible("سُلّمت بعد أن تأكد أنها راجعة");
  }
}

/** null لما لا يغير الشحنة: وصلت مخزنها، أو تنتقل بين فروعها */
function sayingOf(
  row: ShipmentRow,
  { saidAt, postponedTo }: UpdateRow,
  meaning: CarrierMeaning,
  reason: CarrierStatusMeaning["reason"],
): CarrierSaid | null {
  switch (meaning) {
    case "delivered":
      return { type: "deliver" };
    case "out":
      // أول خروج بدأ يوم استلمتها
      return row.attemptFailedAt === null ? null : { type: "start_visit" };
    case "failed":
      return { type: "fail_attempt", reason: reason ?? "not_available" };
    case "postponed":
      return { type: "postpone", postponedTo: postponedTo ?? addDays(isoDayOf(saidAt), 1) };
    case "returning":
    case "returned":
      return row.returnDecidedAt ? null : { type: "confirm_return" };
    case "lost":
      return { type: "report_missing" };
    default:
      return null;
  }
}

/** قبضت غير مبلغنا: يقف هذا السطر وحده حتى يُحسم */
async function compareAmount(tx: Tx, row: ShipmentRow, said: number | null): Promise<void> {
  if (said === null || said === row.codAmount) return;
  const line = await lineOf(tx, row.id, "delivery");
  if (line) await saveLine(tx, line.id, { saidCash: said, isDisputed: true });
}
