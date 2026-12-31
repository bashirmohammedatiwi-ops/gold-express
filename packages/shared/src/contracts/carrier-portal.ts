/** بوابة شركة التوصيل: دخول من يعمل فيها، وشحناتها، وما تقوله عنها، وحسابها ومطابقته */
import { z } from "zod";
import {
  CARRIER_USER_JOB_CODES,
  CARRIER_USER_STATE_CODES,
  PORTAL_PLACE_CODES,
  PORTAL_REASONS,
  PORTAL_SAYING_CODES,
} from "../carrier-portal.ts";
import { GOVERNORATE_CODES } from "../governorates.ts";
import { SIDE_STATE_CODES } from "../reconciliation.ts";
import { MOST_BULK } from "./bulk.ts";
import { carrierSettlementSchema } from "./carriers.ts";
import {
  amount,
  dayText,
  id,
  idText,
  instant,
  optionalText,
  phoneSchema,
  searchText,
  text,
} from "./fields.ts";
import { CODE_SOURCES } from "./merchant-activation.ts";

const count = z.number().int();
const sum = z.number().int();

export const carrierMeSchema = z.object({
  id: z.uuid(),
  fullName: z.string(),
  phone: z.string(),
  job: z.enum(CARRIER_USER_JOB_CODES),
  carrierId: id,
  carrierName: z.string(),
  /** تسجّل ما يحدث من هنا. غيرها أخبارها من نظامها أو من موظفنا، وترى فقط */
  mayTell: z.boolean(),
});
export type CarrierMe = z.infer<typeof carrierMeSchema>;

export const carrierUserSchema = z.object({
  id: z.uuid(),
  fullName: z.string(),
  phone: z.string(),
  job: z.enum(CARRIER_USER_JOB_CODES),
  state: z.enum(CARRIER_USER_STATE_CODES),
  addedByName: z.string(),
  lastSeenAt: instant.nullable(),
  inviteEndsAt: instant.nullable(),
});
export type CarrierUser = z.infer<typeof carrierUserSchema>;
export const carrierUsersSchema = z.object({
  items: z.array(carrierUserSchema),
  /** رسالة، أو كلمة مؤقتة تظهر لمن أضافه ما دامت الرسائل مغلقة */
  codeFrom: z.enum(CODE_SOURCES),
  /** ما يفتحه في متصفحه. null: لم يُضبط للبوابة عنوان على الخادم بعد */
  address: z.string().nullable(),
});
export type CarrierUsers = z.infer<typeof carrierUsersSchema>;
export const carrierUserBody = z.object({
  fullName: text(80, 2),
  phone: phoneSchema,
  job: z.enum(CARRIER_USER_JOB_CODES),
});
/** تظهر مرة واحدة. null: يدخل برمز يصل هاتفه */
export const carrierUserPassSchema = z.object({ temporaryPassword: z.string().nullable() });
export type CarrierUserPass = z.infer<typeof carrierUserPassSchema>;

export const PORTAL_VIEWS = {
  waiting: "تؤكد استلامها",
  with_you: "عندكم",
  /** أجّلتموها إلى اليوم أو قبله */
  due: "حان موعدها",
  to_return: "ترجع إلينا",
  on_way_back: "أعدتموها",
  ended: "انتهت",
  all: "كلها",
} as const;
export type PortalView = keyof typeof PORTAL_VIEWS;
const PORTAL_VIEW_CODES = Object.keys(PORTAL_VIEWS) as [PortalView, ...PortalView[]];

export const portalParcelsQuery = z.object({
  view: z.enum(PORTAL_VIEW_CODES).default("with_you"),
  governorate: z.enum(GOVERNORATE_CODES).optional(),
  search: searchText,
  cursor: idText.optional(),
});
export const portalParcelSchema = z.object({
  id,
  number: z.string(),
  place: z.enum(PORTAL_PLACE_CODES),
  state: z.enum(SIDE_STATE_CODES),
  governorate: z.enum(GOVERNORATE_CODES),
  areaName: z.string().nullable(),
  cod: amount,
  pieces: count,
  /** قسم رجع من شحنة أخذ الزبون بعضها */
  isPart: z.boolean(),
  givenAt: instant.nullable(),
  /** أجّلتموها إليه */
  postponedTo: z.string().nullable(),
  /** خرجت مرة ولم تُسلَّم */
  wasTried: z.boolean(),
  endedAt: instant.nullable(),
  /** آخر ما قلتموه، ومتى */
  said: z
    .object({ saying: z.enum(PORTAL_SAYING_CODES), reason: z.string().nullable(), at: instant })
    .nullable(),
  /** بياناته عندكم ما دامت الشحنة عندكم. بعدها null */
  customer: z
    .object({
      name: z.string(),
      phone: z.string(),
      phone2: z.string().nullable(),
      address: z.string(),
      goods: z.string().nullable(),
      notes: z.string().nullable(),
      allowOpen: z.boolean(),
    })
    .nullable(),
});
export type PortalParcel = z.infer<typeof portalParcelSchema>;
export const portalCountsSchema = z.object({
  waiting: count,
  with_you: count,
  due: count,
  to_return: count,
  on_way_back: count,
});
export type PortalCounts = z.infer<typeof portalCountsSchema>;
export const portalParcelsSchema = z.object({
  items: z.array(portalParcelSchema),
  nextCursor: z.number().int().nullable(),
});

export const portalParcelFileSchema = portalParcelSchema.extend({
  can: z.object({
    receive: z.boolean(),
    say: z.array(z.enum(PORTAL_SAYING_CODES)),
    /** صورة إثبات: ما دامت عندكم، ويوماً بعد أن تنتهي */
    photo: z.boolean(),
  }),
  photos: z.array(z.object({ sentAt: instant })),
  history: z.array(
    z.object({
      id,
      at: instant,
      saying: z.enum(PORTAL_SAYING_CODES).nullable(),
      reason: z.string().nullable(),
      amount: amount.nullable(),
      postponedTo: z.string().nullable(),
      note: z.string().nullable(),
      byName: z.string().nullable(),
      /** وصل ولم يُطبَّق، ولماذا */
      problem: z.string().nullable(),
    }),
  ),
});
export type PortalParcelFile = z.infer<typeof portalParcelFileSchema>;

export const portalReceiveBody = z.object({
  numbers: z.array(text(40)).min(1).max(MOST_BULK),
});
export const portalReceivedSchema = z.object({
  received: count,
  refused: z.array(z.object({ number: z.string(), message: z.string() })),
});
export type PortalReceived = z.infer<typeof portalReceivedSchema>;

/** ما أعادوه إلى فرعنا دفعة واحدة. يبقى بعهدتهم حتى نمسحه نحن */
export const portalSendBackBody = portalReceiveBody;
export const portalSentBackSchema = z.object({
  sentBack: count,
  refused: portalReceivedSchema.shape.refused,
});
export type PortalSentBack = z.infer<typeof portalSentBackSchema>;

export const portalSayBody = z
  .object({
    /** يولده من يضغط، فلا يُسجل الضغط مرتين خبرين */
    requestId: z.uuid(),
    saying: z.enum(PORTAL_SAYING_CODES).exclude(["received"]),
    reason: z.enum(PORTAL_REASONS).nullable().default(null),
    /** ما قبضتموه. يلزم إذا أخذ قسماً منها */
    amount: amount.nullable().default(null),
    postponedTo: dayText.nullable().default(null),
    note: optionalText(300).default(null),
  })
  .superRefine(({ saying, reason, amount, postponedTo }, ctx) => {
    const need = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", message, path: [path] });
    if (saying === "failed" && reason === null) need("reason", "اختر سبب عدم التسليم");
    if (saying === "partial" && amount === null) need("amount", "اكتب ما قبضتموه");
    if (saying === "postponed" && postponedTo === null) need("postponedTo", "اختر الموعد الجديد");
  });
/** message: وصل ولم يُطبَّق بعد، ولماذا */
export const portalSaidSchema = z.object({
  parcel: portalParcelFileSchema,
  message: z.string().nullable(),
});
export type PortalSaid = z.infer<typeof portalSaidSchema>;

export const portalAccountSchema = z.object({
  /** ما عليكم وما لكم، قبل التسوية */
  youOwe: sum,
  weOwe: sum,
  cash: sum,
  fee: sum,
  other: sum,
  disputed: sum,
});
export type PortalAccount = z.infer<typeof portalAccountSchema>;
/** من سوّاها عندنا وبأي دفعة خرجت شأننا نحن */
export const portalSettlementsSchema = z.object({
  items: z.array(carrierSettlementSchema.omit({ byName: true, payoutId: true })),
});
export type PortalSettlement = z.infer<typeof portalSettlementsSchema>["items"][number];

export const portalHomeSchema = z.object({
  counts: portalCountsSchema,
  /** المحافظات التي اتفقنا أن تعملوا فيها */
  governorates: z.array(z.enum(GOVERNORATE_CODES)),
  /** للمدير وحده */
  account: portalAccountSchema.nullable(),
  /** فروق في المطابقات تنتظر جوابكم. للمدير وحده */
  asked: count,
});
export type PortalHome = z.infer<typeof portalHomeSchema>;

export const portalAnswerBody = z
  .object({
    /** رقم ذهب اكسبرس هو الصحيح، فينتهي الفرق. وإلا فجوابكم مكتوب */
    agrees: z.boolean(),
    note: optionalText(400).default(null),
  })
  .refine(({ agrees, note }) => agrees || note !== null, {
    message: "اكتبوا ما عندكم، فنراجعه",
    path: ["note"],
  });
