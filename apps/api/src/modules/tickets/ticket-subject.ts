/** عمّا تسأل التذكرة، ومن يسأل: يُقرأ اسمه وهاتفه من الشحنة أو من حساب التاجر إذا لم يُكتبا */
import { type TicketBody, topicOf } from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { merchants, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { invalidField } from "../../lib/errors.ts";
import { merchantsInScope, shipmentsInScope } from "../../lib/scope.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";

export interface Subject {
  shipmentId: number | null;
  merchantId: number | null;
  /** من يجيب: فرع التاجر، أو الفرع الذي يوصل للزبون */
  branchId: number | null;
  askerName: string;
  phone: string;
}

export async function subjectOf(tx: Tx, actor: Actor, body: TicketBody): Promise<Subject> {
  if (body.number) return ofShipment(tx, actor, body, body.number);
  const { label, needsShipment } = topicOf(body.topic);
  if (needsShipment) throw invalidField("number", `اكتب رقم الشحنة، فالموضوع «${label}»`);
  if (body.asker === "merchant") {
    if (body.merchantId === null) throw invalidField("merchantId", "اختر التاجر");
    const merchant = await merchantOf(tx, body.merchantId, merchantsInScope(actor));
    if (!merchant) throw invalidField("merchantId", "اختر تاجراً من فروعك");
    return { shipmentId: null, ...ofMerchant(merchant, body) };
  }
  if (!body.name) throw invalidField("name", "اكتب اسم الزبون");
  if (!body.phone) throw invalidField("phone", "اكتب رقمه، لنعود إليه");
  return {
    shipmentId: null,
    merchantId: null,
    branchId: actor.branchId,
    askerName: body.name,
    phone: body.phone,
  };
}

async function ofShipment(
  tx: Tx,
  actor: Actor,
  body: TicketBody,
  number: string,
): Promise<Subject> {
  const [row] = await tx
    .select()
    .from(shipments)
    .where(and(eq(shipments.number, number), shipmentsInScope(actor)));
  if (!row) throw invalidField("number", "لا توجد شحنة بهذا الرقم في فروعك");
  // لا نبحث عن التاجر المُدخل خارج نطاق الموظف. إن اختاره فالشحنة وحدها تثبت المطابقة.
  if (body.asker === "merchant" && body.merchantId !== null && body.merchantId !== row.merchantId)
    throw invalidField("number", "رقم الشحنة لا يطابق التاجر المختار. راجع الرقم أو اختيار التاجر");
  return aboutShipment(tx, row, body);
}

/** الشحنة قُرئت في نطاق من يسأل، أو يفتحها النظام */
export async function aboutShipment(
  tx: Tx,
  row: ShipmentRow,
  body: Pick<TicketBody, "asker" | "name" | "phone">,
): Promise<Subject> {
  if (body.asker === "merchant") {
    // قد يكون التاجر في فرع آخر لا يراه من رد على مكالمته
    const merchant = await elevated(tx, () => merchantOf(tx, row.merchantId, undefined));
    return { shipmentId: row.id, ...ofMerchant(onlyRow(merchant ? [merchant] : []), body) };
  }
  return {
    shipmentId: row.id,
    merchantId: row.merchantId,
    branchId: row.destinationBranchId,
    askerName: body.name ?? row.recipientName ?? "الزبون",
    phone: body.phone ?? row.recipientPhone,
  };
}

const ofMerchant = (
  merchant: { id: number; name: string; phone: string; branchId: number },
  { name, phone }: Pick<TicketBody, "name" | "phone">,
) => ({
  merchantId: merchant.id,
  branchId: merchant.branchId,
  askerName: name ? `${name}، ${merchant.name}` : merchant.name,
  phone: phone ?? merchant.phone,
});

async function merchantOf(tx: Tx, id: number, scope: ReturnType<typeof merchantsInScope>) {
  const [merchant] = await tx
    .select({
      id: merchants.id,
      name: merchants.name,
      phone: merchants.phone,
      branchId: merchants.branchId,
    })
    .from(merchants)
    .where(and(eq(merchants.id, id), scope));
  return merchant;
}
