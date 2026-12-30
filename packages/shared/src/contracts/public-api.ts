/**
 * واجهة الربط /v1، كما يراها مبرمج التاجر. لا يُحذف حقل ولا يتغير معناه بعد نشره:
 * التغيير الجذري يأتي بنسخة جديدة، وتبقى هذه سنة على الأقل.
 */
import { z } from "zod";
import type { ApiErrorCode } from "../api-errors.ts";
import { API_EVENT_TYPES } from "../api-events.ts";
import { TEST_STEP_NAMES } from "../api-test-life.ts";
import { GOVERNORATE_CODES } from "../governorates.ts";
import { KEY_MODES } from "../merchant-keys.ts";
import { amountProblem, OWN_NEED_CODES, valueProblem } from "../merchant-shipment.ts";
import { FAILURE_REASON_CODES, STATUSES } from "../shipment.ts";
import { governorateNamed } from "../written-place.ts";
import { id, optionalText, text } from "./fields.ts";
import { labelsQuery, shipmentCreateBody } from "./shipments.ts";

/** خطأ برمزه. النص بلغتيه من API_ERRORS */
export const apiProblem = (code: ApiErrorCode, path: string[] = []) =>
  ({ code: "custom", message: code, params: { api: code }, path }) as const;

const province = z.string().transform((name, ctx) => {
  const code = governorateNamed(name);
  if (code) return code;
  ctx.addIssue(apiProblem("unknown_province"));
  return z.NEVER;
});

const sent = shipmentCreateBody.shape;
/** المكان كما يكتبه أي نظام */
export const apiPlace = { province, area: optionalText(120), area_id: id.nullable() };
const changeable = {
  name: sent.recipientName,
  phone: sent.recipientPhone,
  phone2: sent.recipientPhone2,
  ...apiPlace,
  address: sent.address,
  cod_amount: sent.codAmount,
  declared_value: sent.declaredValue,
  pieces: sent.pieces,
  description: sent.description,
  notes: sent.notes,
  allow_open: sent.allowOpen,
};

interface Amounts {
  cod_amount: number;
  declared_value: number | null;
}
export function apiAmountsProblem({
  cod_amount: cod,
  declared_value: value,
}: Amounts): { field: keyof Amounts; code: ApiErrorCode } | null {
  if (amountProblem(cod)) return { field: "cod_amount", code: "invalid_amount" };
  if (!valueProblem(cod, value)) return null;
  const code =
    value === null
      ? "declared_value_required"
      : value < cod || value === 0
        ? "declared_value_too_low"
        : "invalid_amount";
  return { field: "declared_value", code };
}

/** حدود العراق. ما خرج عنها خطأ في نظام التاجر، كصفرين أو طول مكان عرض */
const degrees = (from: number, to: number) => z.coerce.number().min(from).max(to);
/**
 * موقع الزبون إذا كان عند التاجر. يفيد المندوب ولا تتوقف عليه الشحنة، فما لا يصلح منه يُترك
 * ومعه تنبيه. ومن كان يرسل حقلاً بهذا الاسم من قبل لا تُرفض شحنته.
 */
const apiLocation = z
  .object({ lat: degrees(29, 37.5), lng: degrees(38.7, 48.7) })
  .nullable()
  .catch(null)
  .default(null);
export type ApiLocation = NonNullable<z.output<typeof apiLocation>>;

/** ما يخص الزبون والطلب كله */
export const apiSharedFields = {
  /** رقم الطلب في نظام التاجر. إرساله مرتين يعيد الشحنة الأولى */
  reference: text(60),
  store_id: id.nullable().default(null),
  name: changeable.name.default(null),
  phone: changeable.phone,
  phone2: changeable.phone2.default(null),
  province,
  area: apiPlace.area.default(null),
  area_id: apiPlace.area_id.default(null),
  address: changeable.address,
  location: apiLocation,
  notes: changeable.notes.default(null),
  /** غيابه: قاعدة الحساب */
  allow_open: changeable.allow_open.optional(),
};
/** ما يخص الطرد وحده */
export const apiParcelFields = {
  cod_amount: changeable.cod_amount,
  declared_value: changeable.declared_value.default(null),
  pieces: changeable.pieces.default(1),
  description: changeable.description.default(null),
};

/** خمسة حقول تكفي: رقم الطلب والهاتف والمحافظة والعنوان والمبلغ */
export const apiShipmentBody = z
  .object({ ...apiSharedFields, ...apiParcelFields })
  .superRefine((shipment, ctx) => {
    const wrong = apiAmountsProblem(shipment);
    if (wrong) ctx.addIssue(apiProblem(wrong.code, [wrong.field]));
  });
export type ApiShipmentInput = z.output<typeof apiShipmentBody>;

export const API_BATCH = 100;
/** كل شحنة تُفحص وحدها، فلا تفشل الدفعة كلها */
export const apiBatchBody = z.object({
  shipments: z.array(z.unknown()).min(1).max(API_BATCH),
});
export const apiBatchReference = z.object({ reference: z.string() });
/** ما لا يُرسل لا يتغير */
export const apiShipmentEditBody = z.object(changeable).partial();
export type ApiShipmentEdit = z.output<typeof apiShipmentEditBody>;

export const apiQuoteBody = z.object({
  store_id: id.nullable().default(null),
  province,
  area: apiPlace.area.default(null),
  area_id: apiPlace.area_id.default(null),
});

const texts = { message: z.string(), message_en: z.string() };
export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    ...texts,
    fields: z.array(z.object({ field: z.string(), code: z.string(), ...texts })),
  }),
});
export type ApiErrorBody = z.infer<typeof apiErrorSchema>;

const apiAreaSchema = z.object({
  id,
  name: z.string(),
  province: z.string(),
  province_code: z.enum(GOVERNORATE_CODES),
});
export const apiAreasSchema = z.object({ items: z.array(apiAreaSchema) });
export const apiQuoteSchema = z.object({ fee: z.number().int(), area: apiAreaSchema });

/** أجرة كل منطقة معاً، لمتجر يعرضها عند الدفع ولا ينتظرنا في كل طلب */
export const apiFeesQuery = z.object({
  store_id: z.coerce.number().pipe(id).nullable().default(null),
});
export const apiFeesSchema = z.object({
  /** fee تكون null إذا لا نوصل إليها بعد */
  items: z.array(apiAreaSchema.extend({ fee: z.number().int().nullable() })),
});
export type ApiFees = z.infer<typeof apiFeesSchema>;

/** لمن يعمل هذا المفتاح. أول ما يسأل عنه نظام رُبط الآن */
export const apiAccountSchema = z.object({
  name: z.string(),
  mode: z.enum(KEY_MODES),
  /** false: الحساب متوقف، فلا تُنشأ شحنات جديدة */
  is_active: z.boolean(),
  stores: z.array(z.object({ id, name: z.string() })),
  can: z.object({ create_shipments: z.boolean(), see_fees: z.boolean() }),
});
export type ApiAccount = z.infer<typeof apiAccountSchema>;

/** النظام يسجل عنوانه بنفسه، فلا ينسخه صاحب الحساب بيده */
export const apiWebhookBody = z.object({ url: text(500) });
export const apiWebhookSchema = z.object({
  url: z.string(),
  /** يعود هنا وحده. طلب جديد للعنوان نفسه يعيد سراً غيره */
  secret: z.string(),
});
export type ApiWebhook = z.infer<typeof apiWebhookSchema>;

/** مكان الشحنة في طلب من عدة طرود. number رقم أول طرد */
const apiOrderPlaceSchema = z.object({
  number: z.string(),
  parcel: z.number().int(),
  parcels: z.number().int(),
});

export const apiShipmentSchema = z.object({
  number: z.string(),
  reference: z.string().nullable(),
  /** null لما أُرسل وحده */
  order: apiOrderPlaceSchema.nullable(),
  store_id: id.nullable(),
  status: z.enum(STATUSES),
  status_text: z.string(),
  /** في طريقها إليك، أو رجعت */
  is_returning: z.boolean(),
  /** ما توقفت عليه وينتظر جوابك */
  needs: z.enum(OWN_NEED_CODES).nullable(),
  /** قيمتها عالية، ولا تُستلم حتى يوافق مدير الفرع */
  pending_approval: z.boolean(),
  name: z.string().nullable(),
  phone: z.string(),
  phone2: z.string().nullable(),
  province: z.string(),
  province_code: z.enum(GOVERNORATE_CODES),
  area: z.object({ id, name: z.string() }).nullable(),
  address: z.string(),
  cod_amount: z.number().int(),
  declared_value: z.number().int().nullable(),
  /** null إذا لم تُعرف المنطقة بعد، أو لا يرى المفتاح الأجرة */
  fee: z.number().int().nullable(),
  pieces: z.number().int(),
  description: z.string().nullable(),
  notes: z.string().nullable(),
  allow_open: z.boolean(),
  failure_reason: z.enum(FAILURE_REASON_CODES).nullable(),
  failure_text: z.string().nullable(),
  postponed_to: z.string().nullable(),
  /** مندوبنا الذي خرج بها إلى الزبون الآن. phone يكون null إذا لا يُعطى رقمه للمتاجر */
  courier: z.object({ name: z.string(), phone: z.string().nullable() }).nullable(),
  /** صورة ما سُلّم، تُفتح بالمفتاح نفسه. null إذا لم يصوّر المندوب، أو لا تُعطى للمتاجر */
  delivery_photo_url: z.string().nullable(),
  tracking_url: z.string(),
  label_url: z.string(),
  created_at: z.string(),
  status_changed_at: z.string(),
  warnings: z.array(z.object({ code: z.string(), ...texts })),
});
export type ApiShipment = z.infer<typeof apiShipmentSchema>;
export const apiShipmentPageSchema = apiShipmentSchema.extend({
  timeline: z.array(z.object({ at: z.string(), text: z.string() })),
});
export type ApiShipmentPage = z.infer<typeof apiShipmentPageSchema>;

export const apiBatchSchema = z.object({
  created: z.number().int(),
  refused: z.number().int(),
  /** بترتيب ما أُرسل. واحد من الاثنين فقط */
  results: z.array(
    z.object({
      reference: z.string().nullable(),
      shipment: apiShipmentSchema.nullable(),
      error: apiErrorSchema.shape.error.nullable(),
    }),
  ),
});
export type ApiBatch = z.infer<typeof apiBatchSchema>;

/** يحرك المبرمج شحنته التجريبية. شحنة المفتاح الحقيقي لا يحركها إلا عملنا عليها */
export const apiTestStepBody = z.object({ step: z.enum(TEST_STEP_NAMES) });

export const apiNumber = z.string().regex(/^[A-Z0-9-]{1,20}$/);
/** numbers=A,B,C */
export const apiLabelsQuery = z.object({
  paper: labelsQuery.shape.paper,
  numbers: z
    .string()
    .transform((list) => [...new Set(list.split(","))])
    .pipe(z.array(apiNumber).min(1).max(API_BATCH)),
});

/** ما يصل عن الشحنة مع حدثها. بلا هاتف زبون ولا عنوانه */
export const apiEventShipmentSchema = apiShipmentSchema
  .pick({
    ...{ number: true, reference: true, order: true, store_id: true },
    ...{ status: true, status_text: true },
    ...{ is_returning: true, cod_amount: true, failure_reason: true, failure_text: true },
    ...{ postponed_to: true, courier: true, delivery_photo_url: true },
  })
  .extend({
    /** لما أعاده الزبون عند التسليم: رقم الشحنة التي أخذ منها الباقي */
    part_of: z.string().nullable(),
  });
export type ApiEventShipment = z.infer<typeof apiEventShipmentSchema>;

export const apiEventSchema = z.object({
  /** يزيد دائماً. الأكبر أحدث، ومن وصله الرقم من قبل يتجاهله */
  id: z.number().int(),
  type: z.enum(API_EVENT_TYPES),
  created_at: z.string(),
  /** لمن هو. يهم الشريك الذي يصله ما يحدث عند كل تجاره */
  merchant_id: id,
  data: z.record(z.string(), z.unknown()),
});
export type ApiEvent = z.infer<typeof apiEventSchema>;

export const API_EVENTS_PAGE = 100;
export const apiEventsQuery = z.object({
  /** next من القراءة السابقة. غيابه: من أقدم ما نحفظ */
  after: z
    .string()
    .regex(/^\d{1,19}\.\d{1,15}$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(API_EVENTS_PAGE).default(API_EVENTS_PAGE),
});
export const apiEventsSchema = z.object({
  items: z.array(apiEventSchema),
  /** يُرسل في after المرة القادمة. يبقى كما هو إذا لم يحدث شيء */
  next: z.string().nullable(),
  has_more: z.boolean(),
});
export type ApiEvents = z.infer<typeof apiEventsSchema>;
