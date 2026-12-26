/** رموز التسليم: إرسالها للزبون أو لصاحب حساب التاجر، والبديل من المتابعة، وفحص ما يكتبه المندوب */
import { randomInt } from "node:crypto";
import {
  type CodeWay,
  type codeToBody,
  DELIVERY_CODE,
  formatMoney,
  type StopProof,
  type SubstituteCode,
} from "@dahab/shared";
import { and, asc, eq, gt, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { deliveryCodes } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { fingerprint } from "../../lib/crypto.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import type { Messages } from "../../lib/messages.ts";
import { closeFollowUp, needFollowUp } from "../follow-ups/follow-up-file.ts";
import { ownerOf } from "../merchant-team/owner-account.ts";
import { lockShipment, type ShipmentRow } from "../shipments/shipment-row.ts";
import { proofOf, visitStart } from "./proof.ts";

type CodeRow = typeof deliveryCodes.$inferSelect;
/** المندوب عند زبونه، أو موظف يساعده بالهاتف */
type Side = "courier" | "helper";

const ASKS_FOR_CODE = "لم يصل الزبون رمز التسليم";

export class DeliveryCodesService {
  readonly #db: Db;
  readonly #messages: Messages;
  readonly #key: Buffer;

  constructor(db: Db, messages: Messages, key: Buffer) {
    this.#db = db;
    this.#messages = messages;
    this.#key = key;
  }

  /** يُرجع آخر رقمين من الهاتف الذي وصله */
  async send(
    actor: Actor,
    side: Side,
    number: string,
    { to }: z.output<typeof codeToBody>,
  ): Promise<{ tail: string }> {
    this.#messages.assertOn();
    const { phone, text } = await this.#db.asActor(actor, async (tx) => {
      const row = await stopFor(tx, actor, side, number);
      if (to === "customer") {
        const code = await this.#issue(tx, actor, row, "customer");
        return { phone: row.recipientPhone, text: customerText(row, code) };
      }
      if (!(await wasSentToCustomer(tx, row))) {
        throw new AppError(409, "customer_first", "أرسل الرمز للزبون أولاً");
      }
      const { phone } = await ownerOf(tx, row.merchantId);
      return { phone, text: ownerText(row, await this.#issue(tx, actor, row, "owner")) };
    });
    // بعد الحفظ: رمز وصل الهاتف ولا نعرفه أسوأ من رمز حُفظ ولم يصل
    await this.#messages.send(phone, text);
    return { tail: phone.slice(-2) };
  }

  /** بعد أن كلّم الزبون على رقمه المسجل. يقرؤه له في المكالمة، ويقرؤه الزبون للمندوب */
  substitute(actor: Actor, number: string, meta: RequestMeta): Promise<SubstituteCode> {
    return this.#db.asActor(actor, async (tx) => {
      const row = await stopFor(tx, actor, "helper", number);
      const code = await this.#issue(tx, actor, row, "substitute");
      await writeAudit(tx, meta, {
        ...{ actor, action: "shipment.substitute_code", entity: { id: number, label: number } },
        branchId: row.currentBranchId,
        after: { courier: row.holderName },
      });
      return { code, expiresAt: expiryOf("substitute").toISOString() };
    });
  }

  /** بلا إنترنت يقرؤه المندوب للمتابعة بالهاتف، فتكتبه هي. إعادة رمز كُتب صحيحاً لا تفشل */
  async check(actor: Actor, side: Side, number: string, code: string): Promise<StopProof> {
    // الخطأ يُرمى بعد المعاملة، وإلا لم تُحسب المحاولة
    const checked = await this.#db.asActor(actor, async (tx) => {
      const row = await stopFor(tx, actor, side, number);
      const issued = await issuedInVisit(tx, row);
      const right = issued.find(({ way, codeHash }) => codeHash === this.#hash(row, way, code));
      const open = issued.filter(isOpen);
      if (right && (right.usedAt || isOpen(right))) {
        if (!right.usedAt) await use(tx, right);
        await closeFollowUp(tx, row.id, "answered", actor.id, ["courier_waiting"]);
        return { proof: await proofOf(tx, row) };
      }
      await countWrong(tx, open);
      return { isOver: open.every(({ tries }) => tries + 1 >= DELIVERY_CODE.tries) };
    });
    if (checked.proof) return checked.proof;
    throw invalidField(
      "code",
      checked.isOver ? "انتهى هذا الرمز. أرسل رمزاً جديداً" : "الرمز غير صحيح",
    );
  }

  /** المتابعة تتصل بالزبون الآن، قبل كل ما في قائمتها */
  askHelp(actor: Actor, number: string): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const row = await stopFor(tx, actor, "courier", number);
      await needFollowUp(tx, row, "courier_waiting", ASKS_FOR_CODE);
    });
  }

  async #issue(tx: Tx, actor: Actor, row: ShipmentRow, way: CodeWay): Promise<string> {
    const today = and(
      eq(deliveryCodes.shipmentId, row.id),
      eq(deliveryCodes.way, way),
      gt(deliveryCodes.createdAt, sql`now() - interval '24 hours'`),
    );
    if ((await tx.$count(deliveryCodes, today)) >= DELIVERY_CODE.perDay[way]) {
      throw new AppError(429, "day_limit", OVER_LIMIT[way]);
    }
    await endOpen(tx, row, way);
    const code = String(randomInt(10 ** DELIVERY_CODE.digits)).padStart(DELIVERY_CODE.digits, "0");
    await tx.insert(deliveryCodes).values({
      ...{ shipmentId: row.id, courierId: row.holderUserId ?? "", way },
      codeHash: this.#hash(row, way, code),
      issuedBy: actor.id,
      issuedByName: actor.fullName,
      expiresAt: expiryOf(way),
    });
    return code;
  }

  /** أربعة أرقام تُخمَّن من بصمتها، فتدخل فيها قيمة سرية لا توجد في القاعدة */
  #hash({ number }: ShipmentRow, way: CodeWay, code: string): string {
    return fingerprint(`delivery:${number}:${way}:${code}`, this.#key);
  }
}

/** ماذا بقي بعده */
const OVER_LIMIT: Record<CodeWay, string> = {
  customer: "وصلت هذه الشحنة حد اليوم من الرموز. اتصل بالمتابعة",
  substitute: "وصلت حد اليوم من الرموز البديلة. أرسل الرمز لصاحب المتجر",
  owner: "وصل صاحب المتجر حد اليوم من الرموز. تعود الشحنة مع المندوب، وتُسلَّم غداً",
};
const expiryOf = (way: CodeWay) => new Date(Date.now() + DELIVERY_CODE.minutes[way] * 60_000);
const isOpen = ({ usedAt, expiresAt, tries }: CodeRow): boolean =>
  usedAt === null && expiresAt > new Date() && tries < DELIVERY_CODE.tries;

/** الشحنة مع مندوبها الآن وتحتاج رمزاً. من يساعده غيره، فلا يثبت أحد لنفسه */
async function stopFor(tx: Tx, actor: Actor, side: Side, number: string): Promise<ShipmentRow> {
  const row = await lockShipment(tx, actor, number);
  if (row.status !== "out_for_delivery") {
    throw new AppError(409, "wrong_status", "ليست مع مندوب الآن");
  }
  const isHolder = row.holderUserId === actor.id;
  if (side === "courier" && !isHolder) {
    throw new AppError(409, "not_holder", "ليست بعهدتك");
  }
  if (side === "helper" && isHolder) {
    throw new AppError(403, "own_shipment", "شحنتك أنت. يساعدك موظف غيرك");
  }
  if ((await proofOf(tx, row)).need === "none") {
    throw new AppError(409, "code_not_needed", "هذه الشحنة تُسلَّم بلا رمز");
  }
  return row;
}

const issuedInVisit = (tx: Tx, row: ShipmentRow): Promise<CodeRow[]> =>
  tx
    .select()
    .from(deliveryCodes)
    .where(
      and(
        eq(deliveryCodes.shipmentId, row.id),
        eq(deliveryCodes.courierId, row.holderUserId ?? ""),
        gte(deliveryCodes.createdAt, visitStart(row)),
      ),
    )
    .orderBy(asc(deliveryCodes.id));

const wasSentToCustomer = async (tx: Tx, row: ShipmentRow): Promise<boolean> =>
  (await issuedInVisit(tx, row)).some(({ way }) => way === "customer");

/** الأحدث وحده يصلح من كل نوع */
const endOpen = (tx: Tx, { id }: ShipmentRow, way: CodeWay) =>
  elevated(tx, () =>
    tx
      .update(deliveryCodes)
      .set({ expiresAt: new Date() })
      .where(
        and(
          eq(deliveryCodes.shipmentId, id),
          eq(deliveryCodes.way, way),
          isNull(deliveryCodes.usedAt),
          gt(deliveryCodes.expiresAt, sql`now()`),
        ),
      ),
  );

const use = async (tx: Tx, { id }: CodeRow): Promise<void> => {
  onlyRow(
    await elevated(tx, () =>
      tx
        .update(deliveryCodes)
        .set({ usedAt: new Date() })
        .where(eq(deliveryCodes.id, id))
        .returning({ id: deliveryCodes.id }),
    ),
  );
};

/** لا نعرف أيها قصد، فتُحسب عليها كلها */
const countWrong = async (tx: Tx, open: CodeRow[]): Promise<void> => {
  const ids = open.map(({ id }) => id);
  if (ids.length === 0) return;
  await elevated(tx, () =>
    tx
      .update(deliveryCodes)
      .set({ tries: sql`${deliveryCodes.tries} + 1` })
      .where(and(inArray(deliveryCodes.id, ids), lt(deliveryCodes.tries, DELIVERY_CODE.tries))),
  );
};

const customerText = ({ number, codAmount }: ShipmentRow, code: string): string => {
  const pays = codAmount === 0 ? "مدفوعة، لا تدفع شيئاً" : `مبلغها ${formatMoney(codAmount)}`;
  return `ذهب اكسبرس: ${code} رمز استلام شحنتك ${number}، ${pays}. أعطه للمندوب عندما تستلمها بيدك، لا قبلها.`;
};
const ownerText = ({ number, codAmount }: ShipmentRow, code: string): string =>
  `ذهب اكسبرس: المندوب عند زبون الشحنة ${number}، ${formatMoney(codAmount)}، وهاتف الزبون مغلق. إذا وافقت على تسليمها فاقرأ للمندوب ${code}.`;
