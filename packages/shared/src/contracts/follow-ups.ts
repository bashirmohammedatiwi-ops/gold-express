/** المتابعة: المهمة التالية، ونتيجة كل اتصال، ولوحة المسؤول */
import { z } from "zod";
import { CALL_PARTY_CODES, CALL_RESULT_CODES, callResult, FOLLOW_UP_KINDS } from "../follow-ups.ts";
import { FAILURE_REASON_CODES, STATUSES } from "../shipment.ts";
import { amount, id, idText, instant, optionalText, phoneSchema, text } from "./fields.ts";

const worker = { expectedUserId: z.uuid().optional() };
const held = { ...worker, expectedTaskId: id.optional(), expectedHeldUntil: instant.optional() };
export const takeFollowUpBody = z.object(worker).nullish();
export const releaseFollowUpBody = z
  .object({ ...held, includeState: z.boolean().optional() })
  .nullish();

export const callBody = z
  .object({
    ...held,
    /** يولده التطبيق، فإذا أُرسل مرتين لا يُسجل اتصالان */
    requestId: z.uuid(),
    party: z.enum(CALL_PARTY_CODES),
    result: z.enum(CALL_RESULT_CODES, "اختر ما قاله"),
    postponedTo: z.iso.date().nullable(),
    phone: phoneSchema.nullable(),
    /** كم قبضت شركة التوصيل من مبلغها */
    cash: amount.optional(),
    note: optionalText(400),
  })
  .check(({ value, issues }) => {
    const { needs, parties } = callResult(value.result);
    const missing = (path: string, message: string) =>
      issues.push({ code: "custom", input: value, path: [path], message });
    if (!parties.includes(value.party)) missing("result", "هذه النتيجة ليست لهذا الاتصال");
    if (needs === "date" && !value.postponedTo) missing("postponedTo", "اختر الموعد");
    if (needs === "phone" && !value.phone) missing("phone", "اكتب الرقم");
    if (needs === "cash" && value.cash === undefined) missing("cash", "اكتب كم قبضت الشركة");
    if ((needs === "note" || needs === "cash") && !value.note) missing("note", "اكتب ما قاله");
  });
export type CallBody = z.infer<typeof callBody>;

/** يطلبه المندوب الواقف عند الزبون، أو من يكلمه من الفرع */
export const callRequestBody = z.object({ note: text(400, 3) });

export const callSchema = z.object({
  at: z.string(),
  party: z.enum(CALL_PARTY_CODES),
  result: z.enum(CALL_RESULT_CODES),
  date: z.string().nullable(),
  note: z.string().nullable(),
  actorName: z.string(),
  /** وصل من نظام التاجر، لا من موظف عندنا */
  isMerchants: z.boolean(),
});

const taskSchema = z.object({
  id,
  kind: z.enum(FOLLOW_UP_KINDS),
  number: z.string(),
  branchName: z.string(),
  merchantName: z.string(),
  recipientName: z.string().nullable(),
  areaName: z.string().nullable(),
  /** بمن يُتصل الآن */
  party: z.enum(CALL_PARTY_CODES),
  /** اتصالات بلا رد */
  unanswered: z.number().int(),
  nextAt: z.string(),
  openedAt: z.string(),
  /** ما كتبه من طلب الاتصال */
  note: z.string().nullable(),
  status: z.enum(STATUSES),
  courierName: z.string().nullable(),
  attempts: z.number().int(),
  failureReason: z.enum(FAILURE_REASON_CODES).nullable(),
  reasonText: z.string().nullable(),
  failedAt: z.string().nullable(),
});

/** في القائمة. الأرقام لا تظهر إلا لمن أخذ المهمة */
export const followUpSchema = taskSchema.extend({ holderName: z.string().nullable() });
export type FollowUp = z.infer<typeof followUpSchema>;

/** المهمة المحجوزة لهذا الموظف. أخذها كشف للرقم ويُسجل */
export const followUpTaskSchema = taskSchema.extend({
  heldUntil: z.string(),
  phones: z.array(z.string()),
  codAmount: z.number().int(),
  address: z.string(),
  calls: z.array(callSchema),
  /** حدود الموعد. dateUntil يكون null إذا انتهت أيام التأجيل */
  dateFrom: z.string(),
  dateUntil: z.string().nullable(),
  /** انتهت زياراتها، فيُؤكد راجعها بلا جواب */
  canConfirmReturn: z.boolean(),
});
export type FollowUpTask = z.infer<typeof followUpTaskSchema>;

const placeQuery = z.object({ branchId: idText.optional() });
export const nextFollowUpSchema = z.object({
  task: followUpTaskSchema.nullable(),
  /** مهام أنهاها اليوم */
  doneToday: z.number().int(),
  /** حان وقتها ولم يأخذها أحد */
  waiting: z.number().int(),
  /** مهام لم يحن وقتها بعد، وأقربها */
  later: z.number().int(),
  nextAt: z.string().nullable(),
});
export type NextFollowUp = z.infer<typeof nextFollowUpSchema>;

export const followUpListQuery = placeQuery.extend({
  /** دون تحديد تُعرض كل المفتوحة، ولو كانت محجوزة أو لم يحن موعدها. */
  timing: z.enum(["waiting", "overdue"]).optional(),
  kind: z.enum(FOLLOW_UP_KINDS).optional(),
  cursor: z.string().max(60).optional(),
});
export const followUpListSchema = z.object({
  items: z.array(followUpSchema),
  nextCursor: z.string().nullable(),
});

export const followUpBoardQuery = placeQuery;
export const followUpBoardSchema = z.object({
  waiting: z.number().int(),
  /** حان وقتها منذ نصف ساعة ولم يأخذها أحد */
  untaken: z.number().int(),
  doneToday: z.number().int(),
  /** مواعيد الأسبوع الماضي التي وعدنا بها الزبون، وما سُلّم منها في موعده */
  promises: z.object({ total: z.number().int(), kept: z.number().int() }),
  kinds: z.array(z.object({ kind: z.enum(FOLLOW_UP_KINDS), count: z.number().int() })),
  team: z.array(
    z.object({
      name: z.string(),
      calls: z.number().int(),
      done: z.number().int(),
      /** مهام انتهت على يده اليوم بموعد أو عنوان، لا براجع */
      saved: z.number().int(),
      isBusy: z.boolean(),
    }),
  ),
});
export type FollowUpBoard = z.infer<typeof followUpBoardSchema>;
