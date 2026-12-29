/** نقل النقد بين الصناديق: من أمر به ومن عدّه وختمه وحمله واستلمه */
import { type RemitSums, TRANSFER_KINDS, TRANSFER_STATUSES } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { amount, createdAt, instant } from "./columns.ts";
import { branches } from "./organization.ts";
import { users } from "./users.ts";

export const cashTransfers = pgTable(
  "cash_transfers",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    kind: text("kind", { enum: TRANSFER_KINDS }).notNull(),
    /** الفرع الذي يورّد أو يُموَّل. الطرف الآخر الإدارة العامة */
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    status: text("status", { enum: TRANSFER_STATUSES }).notNull(),
    createdAt: createdAt(),
    approvedBy: uuid("approved_by").references(() => users.id),
    approvedByName: text("approved_by_name"),
    /** يُحسب عند أول عدّ. وفي التمويل هو المبلغ الذي أمرت به الإدارة */
    required: amount("required"),
    sums: jsonb("sums").$type<RemitSums>(),
    senderId: uuid("sender_id").references(() => users.id),
    senderName: text("sender_name"),
    seal: text("seal"),
    carrierId: uuid("carrier_id").references(() => users.id),
    carrierName: text("carrier_name"),
    /** ما خرج فعلاً، وهو ما يبقى في الطريق باسم المرسل */
    sent: amount("sent"),
    sentAt: instant("sent_at"),
    receiverId: uuid("receiver_id").references(() => users.id),
    receiverName: text("receiver_name"),
    received: amount("received"),
    receivedAt: instant("received_at"),
    /** من شهد على استلام فيه فرق */
    acceptedBy: uuid("accepted_by").references(() => users.id),
    acceptedByName: text("accepted_by_name"),
    note: text("note"),
  },
  (t) => [
    index("cash_transfers_branch_idx").on(t.branchId, t.id),
    // أول توريد خرج بعد عدّ نقد شحنة هو الذي حمله
    index("cash_transfers_remit_idx")
      .on(t.branchId, t.sentAt)
      .where(sql`${t.kind} = 'remit' and ${t.sentAt} is not null`),
    index("cash_transfers_on_way_idx")
      .on(t.branchId, t.sentAt)
      .where(sql`${t.kind} = 'remit' and ${t.sentAt} is not null and ${t.receivedAt} is null`),
    index("cash_transfers_open_idx")
      .on(t.status, t.id)
      .where(sql`${t.status} in ('approved', 'counted', 'sent')`),
    uniqueIndex("cash_transfers_one_remit")
      .on(t.branchId)
      .where(sql`${t.kind} = 'remit' and ${t.status} in ('approved', 'counted')`),
    check(
      "cash_transfers_other_people",
      sql`${t.senderId} <> ${t.receiverId} and ${t.carrierId} <> ${t.senderId}
        and ${t.acceptedBy} <> ${t.receiverId} and ${t.approvedBy} <> ${t.senderId}`,
    ),
    check("cash_transfers_sent", sql`(${t.sent} is null) = (${t.sentAt} is null)`),
    check(
      "cash_transfers_received",
      sql`(${t.status} = 'received') = (${t.received} is not null and ${t.receivedAt} is not null)`,
    ),
  ],
);

export const cashTransferWitnesses = pgTable(
  "cash_transfer_witnesses",
  {
    transferId: integer("transfer_id")
      .notNull()
      .references(() => cashTransfers.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    userName: text("user_name").notNull(),
    confirmedAt: instant("confirmed_at"),
  },
  (t) => [
    primaryKey({ columns: [t.transferId, t.userId] }),
    index("cash_transfer_witnesses_user_idx").on(t.userId).where(sql`${t.confirmedAt} is null`),
  ],
);
