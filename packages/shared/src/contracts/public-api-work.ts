/** واجهة الربط بعد الشحنة: مندوب الاستلام، ومشكلة في شحنة، ومبلغ ينتظر الجواب، والكشوف */
import { z } from "zod";
import { AMOUNT_KIND_CODES } from "../amounts.ts";
import { PICKUP_PART_CODES, PICKUP_STATUS_CODES } from "../handovers.ts";
import { OWN_PROBLEM_KINDS, OWN_PROBLEMS, type OwnProblemKind } from "../merchant-help.ts";
import { DUE_KINDS } from "../money.ts";
import { TICKET_STATUS_CODES } from "../tickets.ts";
import { id, idText, optionalText, writtenText } from "./fields.ts";
import type { OwnCompensationState } from "./merchant-help.ts";
import { PAYOUT_STATUSES } from "./payouts.ts";
import { photoIds } from "./photos.ts";

const sum = z.number().int();
const moment = z.string();

/** next يُرسل في cursor المرة القادمة. null: لا شيء بعدها */
export const apiPageQuery = z.object({ cursor: idText.optional() });
const pageOf = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), next: id.nullable() });

// ─── الاستلام ───

const pickupTime = { day: z.iso.date(), part: z.enum(PICKUP_PART_CODES) };
export const apiPickupBody = z.object({
  store_id: id.nullable().default(null),
  /** من times في قراءة الأماكن. غيابه: أقرب موعد */
  time: z.object(pickupTime).nullable().default(null),
  note: optionalText(200).default(null),
});
export const apiPickupSchema = z.object({
  id,
  store_id: id.nullable(),
  ...pickupTime,
  status: z.enum(PICKUP_STATUS_CODES),
  status_text: z.string(),
  is_late: z.boolean(),
  /** جاء المندوب ولم يستلم، ولماذا */
  missed_text: z.string().nullable(),
});
export type ApiPickup = z.infer<typeof apiPickupSchema>;
export const apiPickupPlacesSchema = z.object({
  items: z.array(
    z.object({
      store_id: id.nullable(),
      /** شحنات أُنشئت ولم نستلمها */
      ready: sum,
      times: z.array(z.object(pickupTime)),
      pickup: apiPickupSchema.nullable(),
    }),
  ),
});
export type ApiPickupPlaces = z.infer<typeof apiPickupPlacesSchema>;

// ─── القضايا ───

/** ما يُبلَّغ عنه بمفتاح: ما يخص شحنة. المال والشكوى على شخص يكتبهما صاحبهما من تطبيقه */
export const API_PROBLEMS = OWN_PROBLEM_KINDS.filter(
  (kind) => OWN_PROBLEMS[kind].about === "shipment",
) as [OwnProblemKind, ...OwnProblemKind[]];
export const apiCaseBody = z.object({
  number: z.string().max(20),
  problem: z.enum(API_PROBLEMS),
  text: optionalText(1000).default(null),
  photo_ids: photoIds.default([]),
});
export const apiCaseQuery = apiPageQuery.extend({ number: writtenText().max(20).optional() });
export const apiPhotoSchema = z.object({ id });

/** كلمات الحدث compensation.decided نفسها، ومعها ما لا يصل به حدث */
export const API_COMPENSATION_STATUSES = {
  counting: "proposed",
  answer: "approved",
  objected: "objected",
  paid: "paid",
  refused: "rejected",
  found: "found",
  returned: "taken_back",
} as const satisfies Record<OwnCompensationState, string>;
export const apiCompensationSchema = z.object({
  id,
  status: z.enum(API_COMPENSATION_STATUSES),
  status_text: z.string(),
  /** null قبل القرار */
  amount: sum.nullable(),
  paid_amount: sum.nullable(),
  reason: z.string().nullable(),
  decided_at: moment.nullable(),
  /** يجيب صاحب الحساب من تطبيقه قبل هذا الوقت */
  answer_by: moment.nullable(),
});

export const apiCaseSchema = z.object({
  id,
  number: z.string(),
  reference: z.string().nullable(),
  title: z.string(),
  status: z.enum(TICKET_STATUS_CODES),
  status_text: z.string(),
  opened_at: moment,
  /** موعد ردنا، إذا كان الدور علينا */
  reply_by: moment.nullable(),
});
export type ApiCase = z.infer<typeof apiCaseSchema>;
export const apiCasePageSchema = apiCaseSchema.extend({
  messages: z.array(z.object({ at: moment, from: z.enum(["merchant", "us"]), text: z.string() })),
  compensations: z.array(apiCompensationSchema),
});
export type ApiCasePage = z.infer<typeof apiCasePageSchema>;
export const apiCasesSchema = pageOf(apiCaseSchema);
export type ApiCases = z.infer<typeof apiCasesSchema>;

// ─── المبلغ الذي ينتظر الجواب ───

export const apiApprovalSchema = z.object({
  id,
  number: z.string(),
  reference: z.string().nullable(),
  kind: z.enum(AMOUNT_KIND_CODES),
  cod_amount: sum,
  new_amount: sum,
  /** من يطلب ولماذا */
  text: z.string(),
  asked_at: moment,
  answer_by: moment.nullable(),
  /** أكبر من حد المفتاح، فلا يوافق عليه إلا صاحب الحساب */
  over_limit: z.boolean(),
});
export const apiApprovalsSchema = z.object({ items: z.array(apiApprovalSchema) });
export type ApiApprovals = z.infer<typeof apiApprovalsSchema>;
export const API_ANSWERS = ["approve", "refuse", "to_owner"] as const;
export const apiAnswerBody = z.object({ answer: z.enum(API_ANSWERS) });

// ─── الكشوف ───

export const apiBalanceSchema = z.object({
  /** يُسحب الآن */
  available: sum,
  /** سُلّمت شحنته، ولم يصل نقدها بعد */
  waiting_for_cash: sum,
  /** عليه مشكلة مفتوحة */
  on_hold: sum,
  /** في كشف لم يُدفع بعد */
  in_statements: sum,
  /** على التاجر لنا */
  owed: sum,
  total: sum,
  /** شحنات لم تُسلَّم بعد. لا تدخل في المجموع */
  expected: sum,
});
export type ApiBalance = z.infer<typeof apiBalanceSchema>;
export const apiStatementSchema = z.object({
  id,
  status: z.enum(PAYOUT_STATUSES),
  status_text: z.string(),
  amount: sum,
  lines: sum,
  /** ما قبضناه من الزبائن، وأجرتنا منه */
  collected: sum,
  fees: sum,
  created_at: moment,
  paid_at: moment.nullable(),
  /** لماذا رُفض أو أُلغي */
  reason: z.string().nullable(),
});
export type ApiStatement = z.infer<typeof apiStatementSchema>;
export const apiStatementsSchema = pageOf(apiStatementSchema);
export type ApiStatements = z.infer<typeof apiStatementsSchema>;
export const apiStatementLinesSchema = pageOf(
  z.object({
    id,
    at: moment,
    kind: z.enum(DUE_KINDS),
    kind_text: z.string(),
    /** صاحب الشحنة. في كشف الشريك شحنات تجاره */
    merchant_id: id,
    number: z.string(),
    reference: z.string().nullable(),
    collected: sum,
    fee: sum,
    amount: sum,
  }),
);
export type ApiStatementLines = z.infer<typeof apiStatementLinesSchema>;
