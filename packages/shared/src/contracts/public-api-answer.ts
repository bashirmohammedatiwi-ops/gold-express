/** جواب نظام التاجر عن شحنة توقفت: موعد جديد، أو ترجع، أو ما قاله الزبون حين اتصل به التاجر بنفسه */
import { z } from "zod";
import { OWN_NEED_CODES } from "../merchant-shipment.ts";
import { optionalText, phoneSchema, text } from "./fields.ts";
import { apiShipmentSchema } from "./public-api.ts";

const note = optionalText(400).default(null);
const date = z.iso.date();
const call = z.object({ answer: z.literal("call"), note });

export const apiReplyBody = z.discriminatedUnion("answer", [
  z.object({ answer: z.literal("postpone"), date, note }),
  z.object({ answer: z.literal("return"), note }),
  z.discriminatedUnion("result", [
    call.extend({ result: z.literal("no_answer") }),
    call.extend({ result: z.literal("phone_off") }),
    call.extend({ result: z.literal("new_date"), date }),
    call.extend({ result: z.literal("new_address"), address: text(300, 3) }),
    call.extend({ result: z.literal("new_phone"), phone: phoneSchema }),
    call.extend({ result: z.literal("refused") }),
    call.extend({ result: z.literal("never_ordered") }),
  ]),
]);
export type ApiAnswerInput = z.output<typeof apiReplyBody>;
export type ApiCallResult = Extract<ApiAnswerInput, { answer: "call" }>["result"];

export const apiAnsweredSchema = z.object({
  /** done عُمل به الآن، وwaiting يقرره موظف عندنا */
  result: z.enum(["done", "waiting"]),
  shipment: apiShipmentSchema,
});
export type ApiAnswered = z.infer<typeof apiAnsweredSchema>;

const wayOf = z.object({
  way: z.enum(["now", "staff", "no"]),
  /** لماذا يحتاج موظفاً، أو لا يُقبل الآن */
  why: z.string().nullable(),
});
export type ApiAnswerWay = z.infer<typeof wayOf>;
/** ليعرض نظام التاجر ما يُقبل الآن وحده */
export const apiAnswerWaysSchema = z.object({
  number: z.string(),
  /** ما توقفت عليه. null: لا تنتظر جوابك، وتستطيع تغيير موعدها مع ذلك */
  needs: z.enum(OWN_NEED_CODES).nullable(),
  postpone: wayOf.extend({
    from: z.string().nullable(),
    /** null إذا انتهت أيام التأجيل */
    until: z.string().nullable(),
  }),
  return: wayOf,
  new_address: wayOf,
  new_phone: wayOf,
});
export type ApiAnswerWays = z.infer<typeof apiAnswerWaysSchema>;
