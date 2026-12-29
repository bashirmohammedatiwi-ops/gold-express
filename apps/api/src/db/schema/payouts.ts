/** دفعات التجار: كشف بشحنات وصل نقدها، يراجعه شخص ويوافق عليه غيره ثم يخرج من الصندوق */
import { PAYOUT_METHODS, PAYOUT_REFUSAL_CODES, PAYOUT_STATUSES } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { amount, createdAt, instant } from "./columns.ts";
import { merchantMembers } from "./merchant-team.ts";
import { merchants } from "./merchants.ts";
import { branches } from "./organization.ts";
import { users } from "./users.ts";

export const payouts = pgTable(
  "payouts",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    merchantName: text("merchant_name").notNull(),
    /** فرع محاسبة التاجر، ومن صندوقه تُدفع */
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    status: text("status", { enum: PAYOUT_STATUSES }).notNull(),
    method: text("method", { enum: PAYOUT_METHODS }).notNull(),
    /** مجموع أسطرها. ينقص إذا خرج سطر أو ظهر عليه خصم قبل الدفع */
    amount: amount("amount").notNull(),
    lineCount: integer("line_count").notNull(),
    /** آخر موعد للرد على الطلب */
    dueAt: instant("due_at").notNull(),
    createdAt: createdAt(),
    /** موظف عندنا، أو موظف التاجر من تطبيقه */
    preparedBy: uuid("prepared_by").references(() => users.id),
    askedByMember: integer("asked_by_member").references(() => merchantMembers.id),
    preparedByName: text("prepared_by_name").notNull(),
    /** رقم يولّده الهاتف، فلا يصير الطلب طلبين إذا انقطع الاتصال */
    requestId: uuid("request_id"),
    /** خرج طالبها من عمله قبل خروج المال، فتنتظر تأكيد صاحب الحساب حتى هذا الوقت */
    ownerBy: instant("owner_by"),
    /** أكدها، فلا يوقفها خروج طالبها بعد ذلك */
    confirmedByMember: integer("confirmed_by_member").references(() => merchantMembers.id),
    reviewedBy: uuid("reviewed_by").references(() => users.id),
    reviewedByName: text("reviewed_by_name"),
    /** من هنا يبقى نقدها في صندوق الفرع ولا يحمله توريد. تكتبه القاعدة */
    reviewedAt: instant("reviewed_at"),
    /** فوق حد الفرع تلزم موافقتان من شخصين */
    firstApprovedBy: uuid("first_approved_by").references(() => users.id),
    firstApprovedByName: text("first_approved_by_name"),
    approvedBy: uuid("approved_by").references(() => users.id),
    approvedByName: text("approved_by_name"),
    approvedAt: instant("approved_at"),
    /** من أخرج النقد من صندوقه، ومن يحمله إلى التاجر */
    paidBy: uuid("paid_by").references(() => users.id),
    paidByName: text("paid_by_name"),
    carrierId: uuid("carrier_id").references(() => users.id),
    carrierName: text("carrier_name"),
    outAt: instant("out_at"),
    /** من سجلهم التاجر لحظة خروج المال، وبهم يُؤكَّد وصوله. null ما دام في الصندوق */
    receivers: text("receivers").array(),
    /** اسم من استلم من طرف التاجر */
    receiverName: text("receiver_name"),
    paidAt: instant("paid_at"),
    /** جاءت بدل دفعة ملغاة خرج منها ما لم يصل نقده */
    replacesId: integer("replaces_id").references((): AnyPgColumn => payouts.id),
    refusal: text("refusal", { enum: PAYOUT_REFUSAL_CODES }),
    note: text("note"),
    endedAt: instant("ended_at"),
  },
  (t) => [
    index("payouts_branch_idx").on(t.branchId, t.status, t.id),
    index("payouts_merchant_idx").on(t.merchantId, t.id),
    uniqueIndex("payouts_one_open")
      .on(t.merchantId)
      .where(sql`${t.status} in ('requested', 'reviewed', 'approved', 'out')`),
    index("payouts_asker_idx").on(t.askedByMember).where(sql`${t.askedByMember} is not null`),
    index("payouts_owner_by_idx").on(t.ownerBy).where(sql`${t.ownerBy} is not null`),
    uniqueIndex("payouts_request").on(t.merchantId, t.requestId),
    check("payouts_one_asker", sql`num_nonnulls(${t.preparedBy}, ${t.askedByMember}) = 1`),
    check("payouts_positive", sql`${t.amount} > 0 or ${t.status} in ('cancelled', 'rejected')`),
    check(
      "payouts_owner_while_open",
      sql`${t.ownerBy} is null or ${t.status} in ('requested', 'reviewed', 'approved')`,
    ),
    // من أعدّها أو راجعها لا يوافق عليها
    check(
      "payouts_other_people",
      sql`${t.approvedBy} <> ${t.preparedBy} and ${t.approvedBy} <> ${t.reviewedBy}
        and ${t.approvedBy} <> ${t.firstApprovedBy} and ${t.firstApprovedBy} <> ${t.preparedBy}
        and ${t.firstApprovedBy} <> ${t.reviewedBy}`,
    ),
  ],
);
