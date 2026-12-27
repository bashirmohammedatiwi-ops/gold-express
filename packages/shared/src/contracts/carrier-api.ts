/** ما تستعمله شركة توصيل نظامها يتصل بنا: ما سلّمناها، وما حدث له عندها. بلغة /v1 نفسها */
import { z } from "zod";
import {
  CARRIER_MEANING_CODES,
  CARRIER_UPDATE_STATUSES,
  type CarrierMeaning,
} from "../carriers.ts";
import { FAILURE_REASON_CODES, type FailureReason } from "../shipment.ts";
import { amount, id, idText, optionalText, text } from "./fields.ts";

/** ننتظر أن تؤكد استلامها، أو صارت بعهدتها */
export const CARRIER_API_STATES = ["waiting", "with_you"] as const;
export const apiCarrierParcelsQuery = z.object({
  state: z.enum(CARRIER_API_STATES).optional(),
  cursor: idText.optional(),
});
export const apiCarrierParcelsSchema = z.object({
  items: z.array(
    z.object({
      number: z.string(),
      your_number: z.string().nullable(),
      state: z.enum(CARRIER_API_STATES),
      name: z.string().nullable(),
      phone: z.string(),
      phone2: z.string().nullable(),
      province: z.string(),
      area: z.string().nullable(),
      address: z.string(),
      cod_amount: z.number().int(),
      pieces: z.number().int(),
      description: z.string().nullable(),
      notes: z.string().nullable(),
      allow_open: z.boolean(),
      /** تعود إلينا ولا تُسلَّم */
      return_it: z.boolean(),
    }),
  ),
  next: id.nullable(),
});
export type ApiCarrierParcels = z.infer<typeof apiCarrierParcelsSchema>;

export const MOST_CARRIER_UPDATES = 100;
/** رقم يُطبع ويُمسح: حروف كبيرة وأرقام بلا فراغ */
const printed = text(40).regex(/^[A-Z0-9-]+$/);
export const apiCarrierUpdateBody = z.object({
  /** رقم الخبر عندها. الخبر نفسه مرتين يُطبق مرة */
  id: text(80),
  number: text(30),
  status: text(60),
  at: z.iso.datetime({ offset: true }),
  /** ما قبضته من الزبون */
  amount: amount.nullable().default(null),
  postponed_to: z.iso.date().nullable().default(null),
  note: optionalText(300).default(null),
  your_number: printed.nullable().default(null),
});
export type ApiCarrierUpdate = z.output<typeof apiCarrierUpdateBody>;
export const apiCarrierUpdatesBody = z.object({
  updates: z.array(apiCarrierUpdateBody).min(1).max(MOST_CARRIER_UPDATES),
});
/** repeated: وصل من قبل. not_found: ليست مما سلّمناها */
export const CARRIER_API_RESULTS = [...CARRIER_UPDATE_STATUSES, "repeated", "not_found"] as const;
export type CarrierApiResult = (typeof CARRIER_API_RESULTS)[number];
export const apiCarrierResultsSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      result: z.enum(CARRIER_API_RESULTS),
      message: z.string().nullable(),
    }),
  ),
});
export type ApiCarrierResults = z.infer<typeof apiCarrierResultsSchema>;

/** حالاتنا كما يكتبها نظامها، فلا تحتاج ترجمة. غيرها ينتظر أن يحدد موظف معناه */
export const CARRIER_API_STATUSES: readonly {
  code: string;
  meaning: CarrierMeaning;
  reason: FailureReason | null;
}[] = [
  ...CARRIER_MEANING_CODES.filter((one) => one !== "failed" && one !== "ignored").map(
    (meaning) => ({ code: meaning, meaning, reason: null }),
  ),
  ...FAILURE_REASON_CODES.map((reason) => ({
    ...{ code: `failed.${reason}`, meaning: "failed" as const, reason },
  })),
];
