/**
 * ما يحدث في النظام، ليسمعه أي قسم دون أن يعرفه القسم الذي أصدره.
 * المستمعون يعملون داخل المعاملة نفسها: إذا فشل أحدهم أُلغيت العملية كلها، فلا يختلف رقم عن حدثه.
 * لذلك يكون عملهم قصيراً. الثقيل، كإرسال رسالة أو تقرير، يحفظ مهمة في جدول وتنفذها خدمة خلفية.
 */
import type { ShipmentEvent } from "@dahab/shared";
import type { Tx } from "../db/client.ts";
import type { shipments } from "../db/schema/index.ts";
import type { Actor } from "./actor.ts";

type ShipmentRow = typeof shipments.$inferSelect;

/** إثبات التسليم كما يحتاجه حق التاجر */
export interface DueProof {
  isProven: boolean;
  proofPhoto: string | null;
}

export interface ShipmentHappening {
  type: ShipmentEvent["type"];
  at: Date;
  /** null للنظام نفسه، ولا يفعل غير إعلان الفقدان بعد انتهاء البحث */
  actor: Actor | null;
  /** ما كتبه المنفذ، إن كتب */
  note?: string | null;
  /** لما سجله المندوب بلا إنترنت: ساعة آخر قائمة كانت في هاتفه. ما تغيّر بعدها لم يره */
  knownAt?: Date | undefined;
  /** لتسليم سجله المندوب من هاتفه */
  proof?: DueProof | null;
  /** ما دفعه من أجرة التوصيل من رفضها */
  feePaid?: number | null;
  /** null عند الإنشاء */
  before: ShipmentRow | null;
  after: ShipmentRow;
}
export type ShipmentListener = (tx: Tx, happening: ShipmentHappening) => Promise<void>;

/** تغير عمل موظف التاجر أو صلاحياته أو أُوقف. حاله الجديدة محفوظة، فيقرؤها المستمع */
export type MemberListener = (tx: Tx, memberId: number) => Promise<void>;

export class Events {
  readonly #shipment: ShipmentListener[] = [];
  readonly #member: MemberListener[] = [];

  onShipment(listener: ShipmentListener): void {
    this.#shipment.push(listener);
  }

  async shipment(tx: Tx, happening: ShipmentHappening): Promise<void> {
    for (const listener of this.#shipment) await listener(tx, happening);
  }

  onMember(listener: MemberListener): void {
    this.#member.push(listener);
  }

  async member(tx: Tx, memberId: number): Promise<void> {
    for (const listener of this.#member) await listener(tx, memberId);
  }
}
