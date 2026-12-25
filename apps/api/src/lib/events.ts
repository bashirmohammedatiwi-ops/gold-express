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

export interface ShipmentHappening {
  type: ShipmentEvent["type"];
  at: Date;
  /** null للنظام نفسه، ولا يفعل غير إعلان الفقدان بعد انتهاء البحث */
  actor: Actor | null;
  /** ما كتبه المنفذ، إن كتب */
  note?: string | null;
  /** null عند الإنشاء */
  before: ShipmentRow | null;
  after: ShipmentRow;
}
export type ShipmentListener = (tx: Tx, happening: ShipmentHappening) => Promise<void>;

export class Events {
  readonly #shipment: ShipmentListener[] = [];

  onShipment(listener: ShipmentListener): void {
    this.#shipment.push(listener);
  }

  async shipment(tx: Tx, happening: ShipmentHappening): Promise<void> {
    for (const listener of this.#shipment) await listener(tx, happening);
  }
}
