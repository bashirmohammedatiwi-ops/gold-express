/**
 * خبر من الشركة عن شحنة عندها: يُحفظ كما وصل، ويُترجم، ويُطبق إن كان ممكناً. الخبر نفسه لا يُطبق
 * مرتين، وما لا نعرف معناه أو لا يمكن أن يحدث يبقى ظاهراً لمن يتابع ولا يغير شيئاً.
 */
import {
  type CarrierMeaning,
  type CarrierStatusMeaning,
  type CarrierUpdateStatus,
  STATUS_LABELS,
} from "@dahab/shared";
import { and, eq, isNull, max } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { carrierStatuses, carrierUpdates } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";
import { openCasesOf } from "../cases/shipment-cases.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { confirmParcel } from "./carrier-batch.ts";
import {
  agreedPart,
  askMerchant,
  compareAmount,
  hearAgain,
  impossible,
  isDelivery,
  parcelOfNews,
} from "./carrier-delivery.ts";
import {
  type CarrierRecord,
  carrierOf,
  lockParcel,
  type ParcelRow,
  saveParcel,
  waitForOrderOf,
} from "./carrier-file.ts";
import { sayingOf } from "./carrier-saying.ts";
import { isDecidedPart } from "./partial-refusal.ts";

export interface CarrierNews {
  /** رقم الخبر عند الشركة، أو رقم طلب الموظف */
  externalId: string;
  code: string;
  saidAt: Date;
  /** ما قبضته كما تقول. null إذا لم تقل */
  amount: number | null;
  postponedTo: string | null;
  note: string | null;
  /** من سجله من بوابتها */
  byName?: string;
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

/** تصف لحظة مضت، فإذا وصلت بعد ما هو أحدث منها لا تعيد الشحنة إليها */
const PASSING: readonly CarrierMeaning[] = ["received", "moving", "out", "failed", "postponed"];
/** ما يحدث لقسم رجع من التسليم */
const HAPPENS_TO_PART: readonly CarrierMeaning[] = ["returning", "returned", "lost"];
/** لا يخالف أننا أخرجناها من قائمتها */
const AGREES_REMOVED: readonly CarrierMeaning[] = ["returning", "returned"];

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

  /** حُدد معنى حالة كانت مجهولة، أو سلّمناها، فيُطبق خبر انتظر. ما طُبق أو رآه أحد يبقى كما هو */
  async replay(tx: Tx, updateId: number): Promise<void> {
    const [seen] = await elevated(tx, () =>
      tx.select().from(carrierUpdates).where(eq(carrierUpdates.id, updateId)),
    );
    if (!seen) return;
    const carrier = await carrierOf(tx, seen.carrierId);
    const meaning = await meaningOf(tx, carrier.merchantId, seen.code);
    const locked = await lockAbout(tx, seen.parcelId, meaning);
    const [update] = await elevated(tx, () =>
      tx.select().from(carrierUpdates).where(eq(carrierUpdates.id, updateId)),
    );
    if (!update || update.seenAt || !IS_WAITING_NEWS.includes(update.status)) return;
    const outcome = await this.#apply(tx, { carrier, by: null, ...locked }, update, meaning);
    await saveOutcome(tx, updateId, { ...outcome, parcelId: locked.parcel.id });
  }

  async #record(
    tx: Tx,
    from: Pick<About, "carrier" | "by">,
    heardOf: number,
    news: CarrierNews,
    meaning: CarrierStatusMeaning | null,
  ): Promise<Outcome | null> {
    const { parcel, row } = await lockAbout(tx, heardOf, meaning);
    const parcelId = parcel.id;
    // ساعة متقدمة عندها لا تجعل كل ما بعد خبرها قديماً
    const saidAt = new Date(Math.min(news.saidAt.getTime(), Date.now()));
    const [saved] = await elevated(tx, () =>
      tx
        .insert(carrierUpdates)
        .values({
          ...{ ...news, saidAt },
          ...{ carrierId: parcel.carrierId, parcelId, branchId: parcel.branchId },
          status: "applied",
        })
        .onConflictDoNothing()
        .returning(),
    );
    if (!saved) return null;
    const outcome = await this.#apply(tx, { ...from, parcel, row }, saved, meaning);
    await saveOutcome(tx, saved.id, outcome);
    if (from.by && outcome.status !== "refused") await settleRefused(tx, parcelId, from.by);
    const isOld = outcome.problem === OLD_NEWS;
    await saveParcel(tx, parcelId, {
      ...{ heardAt: new Date(), askedAt: null },
      ...(!isOld && { lastCode: news.code }),
    });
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
    if (about.parcel.status === "listed" && about.by === null) {
      return { status: "early", problem: "لم نسلّمها إليها بعد" };
    }
    if (PASSING.includes(said.meaning) && (await isOlder(tx, update))) {
      return { status: "ignored", problem: OLD_NEWS };
    }
    if (isDecidedPart(about.parcel, said.meaning, update.amount)) {
      return { status: "ignored", problem: null };
    }
    if (isDelivery(said.meaning) && isDelivered(about)) {
      const { isNew, problem } = await hearAgain(tx, about.row, said.meaning, update.amount);
      return { status: problem ? "refused" : isNew ? "applied" : "ignored", problem };
    }
    try {
      // خبر مرفوض لا يترك نصف أثره
      const isNew = await tx.transaction((inner) => this.#follow(inner, about, update, said));
      return { status: isNew ? "applied" : "ignored", problem: null };
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      // من سُئل عنها ورفض لا يُسأل ثانية
      const isAsked = about.parcel.refusedCash !== null;
      if (said.meaning === "partial" && about.parcel.status === "held" && !isAsked) {
        await askMerchant(tx, about.row, update);
      }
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
    if (found.parcel.status === "removed" && AGREES_REMOVED.includes(meaning)) return false;
    let { row } = found;
    assertPossible(found, meaning, by);
    if (found.parcel.status === "given") {
      const { parcel } = found;
      row = await confirmParcel(tx, this.#operations, { carrier, parcel, row, by, name: null });
    }
    const agreed = isDelivery(meaning) ? await agreedPart(tx, row, meaning, update.amount) : null;
    if (meaning === "returned") {
      await saveParcel(tx, found.parcel.id, { saidReturnedAt: update.saidAt });
    }
    const said = sayingOf(row, update, { meaning, reason, agreed });
    if (said === null) return true;
    if (said.type === "report_missing" && (await openCasesOf(tx, row.id, ["missing"])).length > 0) {
      return false;
    }
    const signer = by && { id: by.id, fullName: by.fullName };
    await this.#operations.carrierSaid(tx, signer, row, said, {
      note: update.note,
      happenedAt: update.saidAt,
    });
    if (said.type === "deliver") await compareAmount(tx, row, update.amount);
    return true;
  }
}

/** ما ينتظر أن نعرف معناه، أو أن نسلّم شحنته */
const IS_WAITING_NEWS: readonly CarrierUpdateStatus[] = ["unknown", "early"];
const OLD_NEWS = "أقدم من خبر طبقناه";

/** طبقنا خبراً قالته بعد هذا */
async function isOlder(tx: Tx, { parcelId, saidAt }: UpdateRow): Promise<boolean> {
  const { newest } = onlyRow(
    await elevated(tx, () =>
      tx
        .select({ newest: max(carrierUpdates.saidAt) })
        .from(carrierUpdates)
        .where(and(eq(carrierUpdates.parcelId, parcelId), eq(carrierUpdates.status, "applied"))),
    ),
  );
  return newest !== null && saidAt < newest;
}

/** سأل موظف وسجّل ما حدث، فما رُفض قبله عُرف جوابه ولا يبقى تنبيهاً */
const settleRefused = (tx: Tx, parcelId: number, by: Actor) =>
  elevated(tx, () =>
    tx
      .update(carrierUpdates)
      .set({ seenBy: by.id, seenAt: new Date() })
      .where(
        and(
          eq(carrierUpdates.parcelId, parcelId),
          eq(carrierUpdates.status, "refused"),
          isNull(carrierUpdates.seenAt),
        ),
      ),
  );

const saveOutcome = (tx: Tx, id: number, outcome: Outcome & { parcelId?: number }) =>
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

/** ما لا نعرف معناه يبقى عند السطر الذي جاء برقمه */
async function lockAbout(tx: Tx, parcelId: number, said: CarrierStatusMeaning | null) {
  const id = said ? await parcelOfNews(tx, parcelId, said.meaning) : parcelId;
  await waitForOrderOf(tx, id);
  return lockParcel(tx, id);
}

const isDelivered = ({ parcel, row }: Found): boolean =>
  parcel.status === "ended" && row.status === "delivered";

/** سجلناه قبل أن تقوله: مسحنا الراجع بأيدينا. وما رجع من تسليم لا يخرج ولا يؤجل */
const isKnown = ({ parcel, row }: Found, meaning: CarrierMeaning): boolean => {
  if (row.splitFromId !== null && !HAPPENS_TO_PART.includes(meaning)) return true;
  const isBack = parcel.status === "ended" && row.status !== "delivered";
  return isBack && (meaning === "returned" || meaning === "returning");
};

function assertPossible({ parcel, row }: Found, meaning: CarrierMeaning, by: Actor | null): void {
  if (parcel.status === "listed") throw impossible("لم نسلّمها إليها بعد");
  if (parcel.status === "removed") throw impossible("أُخرجت من قائمتها قبل التسليم");
  if (parcel.status === "ended") throw impossible(`انتهت عندنا: ${STATUS_LABELS[row.status]}`);
  if (parcel.saidReturnedAt && meaning !== "returned" && meaning !== "lost") {
    throw impossible("قالت من قبل إنها أعادتها إلينا");
  }
  // الموظف الذي سألها يعرف ما حدث، ونظامها قد يخلط بين خبرين
  if (row.returnDecidedAt && isDelivery(meaning) && by === null) {
    throw impossible("سُلّمت بعد أن تأكد أنها راجعة");
  }
}
