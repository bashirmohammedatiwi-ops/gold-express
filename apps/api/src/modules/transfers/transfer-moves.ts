/** ما يتحرك من النقد في كل خطوة، وما يُفتح لفروقه من قضايا */
import {
  type NoteCounts,
  type PostedLines,
  receivingEntries,
  requiredOf,
  sendingEntries,
  totalOf,
} from "@dahab/shared";
import type { Tx } from "../../db/client.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import { boxOf, lockBox, postEntry } from "../../lib/ledger.ts";
import { openCashCase } from "../cases/cash-cases.ts";
import type { TransferRow } from "./transfer-rules.ts";
import * as store from "./transfer-store.ts";
import { countsOf } from "./transfer-view.ts";

/** يخرج من صندوق المرسل ما عدّه، ولكل فرق قضية */
export async function sendOff(
  tx: Tx,
  actor: Actor,
  row: TransferRow,
  meta: RequestMeta,
): Promise<void> {
  const counted = (await countsOf(tx, row.id, "send")).at(-1)?.total ?? 0;
  const { required, sums } = store.countedBefore(row);
  if (row.kind === "fund" && counted !== required) {
    throw new AppError(409, "count_differs", "المعدود لا يساوي مبلغ التمويل. أعد العدّ");
  }
  const box = boxOf(actor);
  if ((await lockBox(tx, box)) !== sums.own) {
    throw new AppError(409, "box_moved", "تحرك صندوقك بعد العدّ. عدّ مرة ثانية");
  }
  await post(
    tx,
    actor,
    row,
    sendingEntries({
      branchId: row.branchId,
      senderId: actor.id,
      box,
      inBox: sums.own,
      required,
      counted,
    }),
  );
  const holder = { id: actor.id, name: actor.fullName };
  const about = { subject: { transferId: row.id }, branchId: row.branchId, holder, actor };
  await openCashCase(tx, {
    ...about,
    difference: Math.min(0, counted - required),
    note: "عدّ المرسل أقل من المطلوب",
  });
  await openCashCase(tx, {
    ...about,
    difference: Math.max(0, counted - sums.own),
    note: "عدّ المرسل أكثر مما في صندوقه",
  });
  await store.save(tx, row.id, { status: "sent", sent: counted, sentAt: new Date() });
  await store.log(tx, actor, meta, "cash.transfer_sent", row, {
    amount: counted,
    required,
    seal: row.seal,
    carrier: row.carrierName,
  });
}

/** يُحسب المطلوب والصناديق مقفلة، ويُحفظ كيف حُسب. والعدّ الجديد يبطل الختم والشهود */
export async function countToSend(
  tx: Tx,
  actor: Actor,
  row: TransferRow,
  notes: NoteCounts,
): Promise<void> {
  if (totalOf(notes) === 0) throw invalidField("notes", "اكتب ما عددته");
  const sums = await store.sumsOf(tx, actor, row);
  const required = row.kind === "fund" ? (row.required ?? 0) : requiredOf(sums);
  if (required === 0) throw new AppError(409, "nothing_to_send", "لا نقد يُرسل الآن");
  await store.dropWitnesses(tx, row.id);
  await store.save(tx, row.id, {
    status: "counted",
    senderId: actor.id,
    senderName: actor.fullName,
    required,
    sums,
    seal: null,
    carrierId: null,
    carrierName: null,
  });
  await store.addCount(tx, actor, row.id, "send", notes);
}

/** عُدّ عند المستلم فانتهى النقل. والفرق قضية على من أرسل */
export async function arrive(
  tx: Tx,
  actor: Actor,
  row: TransferRow,
  receiverId: string,
  counted: number,
  meta: RequestMeta,
): Promise<void> {
  if (row.senderId === null || row.senderName === null || row.sent === null) {
    throw new Error(`transfer ${row.id} was not sent`);
  }
  const { branchId, senderId, senderName, sent } = row;
  const box = { branchId: row.kind === "remit" ? null : branchId, userId: receiverId };
  const entries = receivingEntries({ branchId, senderId, box, sent, counted });
  await post(tx, actor, row, entries);
  await openCashCase(tx, {
    subject: { transferId: row.id },
    branchId,
    difference: counted - sent,
    holder: { id: senderId, name: senderName },
    actor,
    note: "فرق عند استلام النقد",
  });
  await store.save(tx, row.id, { status: "received", received: counted, receivedAt: new Date() });
  await store.log(tx, actor, meta, "cash.transfer_received", row, {
    counted,
    difference: counted - sent,
  });
}

async function post(tx: Tx, actor: Actor, row: TransferRow, entries: readonly PostedLines[]) {
  const about = { at: new Date(), branchId: row.branchId, actor, documentId: row.id };
  for (const entry of entries) await postEntry(tx, { ...entry, ...about });
}
