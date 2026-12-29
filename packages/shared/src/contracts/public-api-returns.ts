/** الراجع في واجهة الربط: ما يعود إلى التاجر الآن، وكشف كل مرة سُلّم إليه */
import { z } from "zod";
import { RETURN_FLAW_CODES } from "../handovers.ts";
import { id, idText } from "./fields.ts";
import { apiShipmentSchema } from "./public-api.ts";
import { API_LIST_PAGE } from "./public-api-list.ts";

/** أين الراجع: في الطريق إلى فرعه، أو جاهز في مخزنه، أو خرج إليه وينتظر تأكيده */
export const API_RETURN_STATES = {
  on_the_way: { ar: "في الطريق إلى فرعك", en: "On its way to your branch" },
  ready: { ar: "جاهز في مخزن فرعك", en: "Ready in your branch's warehouse" },
  handing_over: { ar: "خرج إليك وينتظر تأكيدك", en: "On its way to you, waiting for your count" },
} as const;
export type ApiReturnState = keyof typeof API_RETURN_STATES;
export const API_RETURN_STATE_NAMES = Object.keys(API_RETURN_STATES) as [
  ApiReturnState,
  ...ApiReturnState[],
];

const page = {
  store_id: idText.optional(),
  cursor: idText.optional(),
  limit: z.coerce.number().int().min(1).max(API_LIST_PAGE).default(50),
};
export const apiReturnsQuery = z.object({
  /** غيابه: كل ما يعود */
  state: z.enum(API_RETURN_STATE_NAMES).optional(),
  ...page,
});
export type ApiReturnsQuery = z.output<typeof apiReturnsQuery>;
export const apiReturnStatementsQuery = z.object(page);
export type ApiReturnStatementsQuery = z.output<typeof apiReturnStatementsQuery>;

const parcel = apiShipmentSchema.pick({
  ...{ number: true, reference: true, order: true, store_id: true, name: true },
  ...{ cod_amount: true, pieces: true },
});
export const apiReturnSchema = parcel.extend({
  state: z.enum(API_RETURN_STATE_NAMES),
  state_text: z.string(),
  /** لماذا يعود. null إذا قرره التاجر أو لم يُكتب */
  reason_text: z.string().nullable(),
  /** آخر ما تغيّر حاله: وصوله إلى مخزن فرعه لما هو جاهز */
  since: z.string(),
});
export type ApiReturn = z.infer<typeof apiReturnSchema>;
export const apiReturnsSchema = z.object({
  /** عددها كلها، لا ما في الصفحة. بشرط المتجر وحده */
  counts: z.record(z.enum(API_RETURN_STATE_NAMES), z.number().int()),
  /** الأحدث إنشاءً أولاً */
  items: z.array(apiReturnSchema),
  next: id.nullable(),
});
export type ApiReturns = z.infer<typeof apiReturnsSchema>;

export const apiReturnStatementSchema = z.object({
  id,
  store_id: id.nullable(),
  status: z.enum(["confirming", "done"]),
  status_text: z.string(),
  /** عدد ما فيه */
  count: z.number().int(),
  /** المندوب الذي حملها. null إذا أخذها التاجر من الفرع */
  courier_name: z.string().nullable(),
  /** يوم انتهى، أو يوم بدأ ما ينتظر تأكيدك */
  at: z.string(),
  confirmed_by: z.string().nullable(),
  /** أُكد باسم كُتب بلا تطبيق، ولك أن تعترض من التطبيق حتى هذا الوقت */
  objection_until: z.string().nullable(),
});
export type ApiReturnStatement = z.infer<typeof apiReturnStatementSchema>;
export const apiReturnStatementsSchema = z.object({
  items: z.array(apiReturnStatementSchema),
  next: id.nullable(),
});
export type ApiReturnStatements = z.infer<typeof apiReturnStatementsSchema>;
export const apiReturnStatementPageSchema = apiReturnStatementSchema.extend({
  shipments: z.array(
    parcel.extend({
      /** ما كُتب عند تسليمها. null: وصلت سليمة */
      flaw: z.enum(RETURN_FLAW_CODES).nullable(),
      flaw_text: z.string().nullable(),
      note: z.string().nullable(),
    }),
  ),
});
export type ApiReturnStatementPage = z.infer<typeof apiReturnStatementPageSchema>;
