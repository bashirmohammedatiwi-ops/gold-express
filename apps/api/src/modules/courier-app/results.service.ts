/**
 * نتائج المندوب من هاتفه، بترتيب ما سجلها. كل واحدة في معاملتها، فلا توقف مرفوضة ما بعدها.
 * ما لا تقبله حال الشحنة يُحفظ أمام المشرف ولا يضيع، وأهمه التسليم: فيه مال قُبض فعلاً.
 */
import { randomUUID } from "node:crypto";
import {
  backText,
  type CourierResultAnswer,
  type CourierResultBody,
  type courierResultsBody,
  shotsFor,
} from "@dahab/shared";
import { and, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";
import type { AmountRow } from "../amounts/amount-file.ts";
import { comesBackOf } from "../amounts/comes-back.ts";
import { keepExtra, settleCollected } from "../amounts/late-amount.ts";
import { heardApproval } from "../amounts/offline-approval.ts";
import type { ChangeWriter } from "../changes/change-writer.ts";
import { hasTooManyUnplaced, keepUnplaced, unplacedMessage } from "../courier-days/unplaced.ts";
import { expectPhotos } from "../delivery-proof/shipment-photos.service.ts";
import { carriedBy } from "../manifests/carried.ts";
import type { OfflineRecord } from "../shipments/operation-effects.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import { waitForOrder } from "../shipments/order-parcels.ts";
import { claimRequest, completeRequest } from "../shipments/requests.ts";
import { lockShipment, type ShipmentRow } from "../shipments/shipment-row.ts";

/** لم تعد معه، أو انتهت. لا يصلحها هو من هاتفه */
const NOT_HIS = new Set(["not_found", "not_holder", "wrong_status", "other_branch"]);
/** يجيب عن التغيير الذي في هاتفه أولاً، ثم يسجلها */
const ANSWER_FIRST = "change_waiting";

export class CourierResultsService {
  readonly #db: Db;
  readonly #operations: OperationsService;
  readonly #changes: ChangeWriter;
  readonly #secret: Buffer;

  constructor(db: Db, operations: OperationsService, changes: ChangeWriter, secret: Buffer) {
    this.#db = db;
    this.#operations = operations;
    this.#changes = changes;
    this.#secret = secret;
  }

  async receive(
    actor: Actor,
    { sentAt, results }: z.output<typeof courierResultsBody>,
  ): Promise<CourierResultAnswer[]> {
    const now = Date.now();
    // ساعة الهاتف قد تكون خطأ، والفرق بينها وبين ساعتنا يصححها
    const behind = now - Date.parse(sentAt);
    const answers: CourierResultAnswer[] = [];
    for (const result of results) {
      const offline = {
        happenedAt: new Date(Math.min(now, Date.parse(result.at) + behind)),
        knownAt: new Date(Math.min(now, Date.parse(result.knownAt))),
      };
      answers.push({
        requestId: result.requestId,
        ...(await this.#db.asActor(actor, (tx) => this.#receiveOne(tx, actor, result, offline))),
      });
    }
    return answers;
  }

  async #receiveOne(
    tx: Tx,
    actor: Actor,
    result: CourierResultBody,
    offline: OfflineRecord,
  ): Promise<Omit<CourierResultAnswer, "requestId">> {
    // سجل التنفيذ وسجل المشرف منفصلان. يبقى القفل حتى لو تراجع التنفيذ لإحالتها للمشرف.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext('courier_result'), hashtext(${result.requestId}::uuid::text))`,
    );
    try {
      const kept = await tx.transaction((inner) => this.#save(inner, actor, result, offline));
      return kept === null
        ? { outcome: "saved", message: null }
        : { outcome: "supervisor", message: kept };
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      const { code, message } = error;
      const isLost = NOT_HIS.has(code) || (result.result === "deliver" && code !== ANSWER_FIRST);
      if (!isLost || code === "request_reused") return { outcome: "again", message };
      const isKept = await keepForSupervisor(tx, actor, result, offline, message);
      return { outcome: isKept ? "supervisor" : "again", message };
    }
  }

  /** null إذا حُفظت، أو ما قيل عنها إذا وصلت سابقاً وهي أمام المشرف */
  async #save(
    tx: Tx,
    actor: Actor,
    {
      requestId,
      number,
      result: operation,
      collected,
      approvalCode,
      photos = [],
      at: _at,
      knownAt: _known,
      ...rest
    }: CourierResultBody,
    received: OfflineRecord,
  ): Promise<string | null> {
    const before = await unplacedMessage(tx, actor, { requestId, number, result: operation });
    if (before !== null) return before;
    if (await claimRequest(tx, { actorId: actor.id }, { id: requestId, operation, number })) {
      return null;
    }
    // الصورة نفسها لا تُعد مرتين
    if (new Set(photos).size < shotsFor(rest.reason).length) {
      throw new AppError(409, "needs_photos", "صوّرها أولاً، فقضيتها تُفتح على هذه الصور");
    }
    if (operation === "deliver") await waitForOrder(tx, number);
    const row = await lockShipment(tx, actor, number);
    await expectPhotos(tx, actor, row, photos);
    // ساعة هاتف متأخرة لا تجعل النتيجة قبل أن تخرج الشحنة معه
    const happenedAt = new Date(
      Math.max(received.happenedAt.getTime(), (row.wentOutAt ?? row.createdAt).getTime()),
    );
    const heardAt =
      approvalCode === undefined
        ? null
        : await heardApproval(tx, actor, row, approvalCode, this.#secret);
    const offline = { ...received, happenedAt, heardAt };
    const input = { ...rest, operation, offline };
    if (collected === undefined) {
      await this.#operations.apply(tx, actor, row, input);
    } else {
      const money = { amount: collected, happenedAt, knownAt: heardAt ?? received.knownAt };
      const settled = await settleCollected(tx, actor, row, money, this.#changes);
      const after = await this.#operations.apply(tx, actor, settled.row, input);
      await keepExtra(tx, actor, after, settled.extra);
      if (settled.unheard)
        await tellUnheard(tx, actor, after, settled.unheard, collected, happenedAt);
    }
    await completeRequest(tx, requestId, row.id);
    return null;
  }
}

/**
 * الهاتف وحده يقول إن الموافقة لم تصله، وقد يكون هو من طلبها. النتيجة محفوظة، ويسأل المشرف عنها
 * قبل أن يُقفل يومه. بلا أرقام: يقرؤه أيضاً من سيعدّ نقده.
 */
async function tellUnheard(
  tx: Tx,
  actor: Actor,
  row: ShipmentRow,
  unheard: AmountRow,
  collected: number,
  happenedAt: Date,
): Promise<void> {
  const back = comesBackOf(unheard);
  if (!back || actor.branchId === null) return;
  await keepUnplaced(tx, actor, actor.branchId, {
    ...{ requestId: randomUUID(), shipmentId: row.id, result: "deliver", collected },
    ...{ note: null, happenedAt },
    message: `وافق التاجر أن يرجع منها ${backText(back)}، وقال المندوب إنه لم يعلم فسلّمها كلها. اسأل الزبون ماذا أخذ وكم دفع`,
  });
}

/**
 * الشحنة قد تكون الآن في فرع لا يراه، فتُقرأ بصلاحية النظام. false لرقم لم يكن معه يوماً، فلا يكتب
 * على شحنة غيره ولا يعرف أنها موجودة، ولمن تراكمت عنده
 */
async function keepForSupervisor(
  tx: Tx,
  actor: Actor,
  { requestId, number, result, collected, feePaid, note = null, photos = [] }: CourierResultBody,
  { happenedAt }: OfflineRecord,
  message: string,
): Promise<boolean> {
  const [shipment] = await elevated(tx, () =>
    tx
      .select({ id: shipments.id })
      .from(shipments)
      .where(and(eq(shipments.number, number), carriedBy(tx, actor.id))),
  );
  if (!shipment || actor.branchId === null || (await hasTooManyUnplaced(tx, actor.id)))
    return false;
  const saved = await keepUnplaced(tx, actor, actor.branchId, {
    ...{ requestId, result, collected: collected ?? feePaid ?? null, note, happenedAt, message },
    shipmentId: shipment.id,
  });
  if (!saved.rowCount) return false;
  // ملفاتها تصل بعدها، والشحنة قد لا تكون معه الآن
  await elevated(tx, () => expectPhotos(tx, actor, shipment, photos));
  return true;
}
