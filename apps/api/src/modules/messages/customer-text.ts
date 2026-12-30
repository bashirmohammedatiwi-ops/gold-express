/**
 * يكتب رسالة الزبون مع العملية نفسها، ويرسلها غيره: انظر sender.ts.
 * ما ينتظر من قبل يسقط، فلا يصل الزبون «خرج إليك المندوب» بعد أن رجع.
 */
import {
  fillText,
  type MessageMoment,
  momentOf,
  shopInText,
  smsParts,
  trackDay,
} from "@dahab/shared";
import { and, eq, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { phoneMessages } from "../../db/schema/index.ts";
import type { ShipmentHappening } from "../../lib/events.ts";
import { templateOf } from "./templates.service.ts";

export async function tellCustomer(
  tx: Tx,
  trackingBase: string,
  { before, after }: ShipmentHappening,
): Promise<void> {
  const moment = momentOf(before, after);
  const hasPassed = before !== null && (moment !== null || before.status !== after.status);
  const isNewPhone = before !== null && before.recipientPhone !== after.recipientPhone;
  if (moment === null && !hasPassed && !isNewPhone) return;
  // من نفذ العملية مندوب أو تاجر، ولا يرى أحدهما ما يُكتب للزبون
  await elevated(tx, async () => {
    if (before) {
      await tx
        .update(phoneMessages)
        .set(hasPassed ? { status: "skipped", reason: "passed" } : { phone: after.recipientPhone })
        .where(and(eq(phoneMessages.shipmentId, after.id), eq(phoneMessages.status, "waiting")));
    }
    if (moment) await write(tx, trackingBase, moment, after);
  });
}

async function write(
  tx: Tx,
  trackingBase: string,
  moment: MessageMoment,
  row: ShipmentHappening["after"],
): Promise<void> {
  const template = await templateOf(tx, moment);
  if (!template.isOn) return;
  const text = fillText(template.text, {
    "رقم الطلب": row.number,
    المتجر: shopInText(row.storeName ?? row.merchantName),
    "رابط المتابعة": `${trackingBase}${row.trackingToken}`,
    الموعد: row.postponedTo ? trackDay(row.postponedTo) : "",
  });
  const values = {
    ...{ moment, shipmentId: row.id, branchId: row.currentBranchId },
    ...{ phone: row.recipientPhone, text, parts: smsParts(text) },
  };
  await tx
    .insert(phoneMessages)
    .values(values)
    // خرجت ورجعت قبل أن نرسل، ثم خرجت في اليوم نفسه
    .onConflictDoUpdate({
      target: [phoneMessages.shipmentId, phoneMessages.moment, phoneMessages.day],
      set: {
        ...values,
        status: "waiting",
        reason: null,
        nextAt: sql`now()`,
        createdAt: sql`now()`,
      },
      setWhere: eq(phoneMessages.status, "skipped"),
    });
}
