/** إدارة مفاتيح الربط من تطبيق التاجر */
import { z } from "zod";
import { API_EVENT_TYPES } from "../api-events.ts";
import {
  KEY_MODES,
  KEY_POWERS,
  KEY_WORK_NAMES,
  MOST_KEY_ADDRESSES,
  mayOpen,
} from "../merchant-keys.ts";
import { id, instant, text } from "./fields.ts";
import { memberStoreSchema, ownerProof } from "./merchant-team.ts";

/** عنوان سيرفر واحد، أو مجموعة عناوين مثل 203.0.113.0/24 */
const address = z.union([z.ipv4(), z.ipv6(), z.cidrv4(), z.cidrv6()], "عنوان السيرفر غير صحيح");

export const keyCreateBody = z
  .object({
    name: text(40, 2),
    mode: z.enum(KEY_MODES),
    work: z.enum(KEY_WORK_NAMES),
    powers: z.array(z.enum(KEY_POWERS)),
    /** null لكل المتاجر، والجديد منها أيضاً */
    storeIds: z.array(id).min(1, "اختر متجراً").nullable(),
    /** فارغة: يعمل من أي سيرفر */
    addresses: z.array(address).max(MOST_KEY_ADDRESSES),
    /** وصل هاتف صاحب الحساب. للحقيقي وحده */
    code: ownerProof.optional(),
  })
  .superRefine(({ mode, work, powers, storeIds }, ctx) => {
    if (mode === "test" && work === "accounts") {
      ctx.addIssue({ code: "custom", path: ["work"], message: "الكشوف للمفتاح الحقيقي وحده" });
    }
    if (!powers.every((power) => mayOpen(work, power))) {
      ctx.addIssue({ code: "custom", path: ["powers"], message: "ليست من عمل هذا المفتاح" });
    }
    if (storeIds !== null && (work === "accounts" || powers.includes("money.use"))) {
      ctx.addIssue({ code: "custom", path: ["storeIds"], message: "المال للحساب كله، لا لمتجر" });
    }
  });
/** isExposed: عرفه غيره، فينتهي القديم الآن. وبدونه يعمل القديم يوماً حتى يُوضع الجديد مكانه */
const isExposed = z.boolean().default(false);
export const keyReplaceBody = z.object({ code: ownerProof.optional(), isExposed });
export const signingReplaceBody = z.object({ isExposed });

export const WEBHOOK_STATES = {
  new: "لم يصل شيء بعد",
  works: "يعمل",
  down: "سيرفرك لا يستقبل، ونحاول كل مدة",
  paused: "متوقف. أصلح سيرفرك ثم أعده",
} as const;
export type WebhookState = keyof typeof WEBHOOK_STATES;
export const WEBHOOK_STATE_CODES = Object.keys(WEBHOOK_STATES) as [WebhookState, ...WebhookState[]];

export const merchantKeySchema = z.object({
  id,
  name: z.string(),
  mode: z.enum(KEY_MODES),
  work: z.enum(KEY_WORK_NAMES),
  powers: z.array(z.enum(KEY_POWERS)),
  /** يعمل به شريك باسم هذا الحساب. لا سر له، وإيقافه خروج من الشريك */
  isPartner: z.boolean(),
  /** مال الحساب يخرج لهذا الشريك. لا ينتهي ذلك بخروجه منه، بل بقرار الإدارة */
  takesMoney: z.boolean(),
  /** null لكل المتاجر */
  stores: z.array(memberStoreSchema).nullable(),
  addresses: z.array(z.string()),
  /** آخر أربعة أحرف منه، ليعرفه صاحبه بين مفاتيحه */
  tail: z.string(),
  createdAt: z.string(),
  lastUsedAt: z.string().nullable(),
  /** المفتاح الذي قبله يعمل حتى هذا الوقت */
  oldWorksUntil: z.string().nullable(),
  /** أوقفناه مؤقتاً لاستعمال غريب */
  pausedAt: z.string().nullable(),
  /** null إذا لم يكتب عنواناً للإشعارات */
  webhook: z.enum(WEBHOOK_STATE_CODES).nullable(),
});
export type MerchantKey = z.infer<typeof merchantKeySchema>;
/** شريك يريد أن يعمل باسم هذا الحساب، وينتظر جواب صاحبه */
export const partnerAskSchema = z.object({
  id,
  partnerName: z.string(),
  askedAt: instant,
});
export type PartnerAsk = z.infer<typeof partnerAskSchema>;
export const keyListSchema = z.object({
  keys: z.array(merchantKeySchema),
  asks: z.array(partnerAskSchema),
  /** صفحة المبرمج. يرسلها صاحب الحساب إليه */
  guideUrl: z.string(),
  /** الحقيقي يُفتح بعد أن تعمل الرسائل. قبلها المفتاح التجريبي */
  canGoLive: z.boolean(),
});
export type KeyList = z.infer<typeof keyListSchema>;
/** المفتاح كاملاً. يظهر في هذا الجواب وحده، ولا نحفظ إلا بصمته */
export const newKeySchema = z.object({ key: merchantKeySchema, secret: z.string() });
export type NewKey = z.infer<typeof newKeySchema>;

export const webhookBody = z.object({ url: text(300) });
/** «جرّب الآن»: رقم الشحنة التجريبية التي مرت حتى التسليم */
export const tryResultSchema = z.object({ number: z.string() });
/** السر كاملاً مرة واحدة. null إذا تغيّر العنوان وبقي السر الأول */
export const webhookSecretSchema = z.object({ secret: z.string().nullable() });
export type WebhookSecret = z.infer<typeof webhookSecretSchema>;

export const webhookSchema = z.object({
  url: z.string(),
  state: z.enum(WEBHOOK_STATE_CODES),
  /** ما ينتظر الإرسال */
  waiting: z.number().int(),
  lastOkAt: z.string().nullable(),
  failingSince: z.string().nullable(),
  /** السر القديم نوقع به أيضاً حتى هذا الوقت */
  oldSecretUntil: z.string().nullable(),
});
export type Webhook = z.infer<typeof webhookSchema>;

export const DELIVERY_STATUSES = ["waiting", "sent", "failed"] as const;
export const keyRequestSchema = z.object({
  ...{ id: z.number().int(), at: z.string(), method: z.string(), path: z.string() },
  ...{ status: z.number().int(), code: z.string().nullable(), note: z.string().nullable() },
  ms: z.number().int(),
});
export const keyDeliverySchema = z.object({
  ...{ id: z.number().int(), at: z.string(), type: z.enum(API_EVENT_TYPES) },
  status: z.enum(DELIVERY_STATUSES),
  attempts: z.number().int(),
  /** رقم الشحنة التي يخصها */
  number: z.string().nullable(),
  httpStatus: z.number().int().nullable(),
  error: z.string().nullable(),
  ms: z.number().int().nullable(),
  nextAt: z.string().nullable(),
});
/** ما أرسله نظام التاجر وما أرسلناه إليه، الأحدث أولاً */
export const keyLogSchema = z.object({
  requests: z.array(keyRequestSchema),
  deliveries: z.array(keyDeliverySchema),
});
export type KeyLog = z.infer<typeof keyLogSchema>;
