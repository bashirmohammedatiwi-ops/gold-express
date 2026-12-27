/** بطاقة الزبون من جهة الإدارة: حدودها، وطلبات الزبائن، ومن توقفت عنه */
import { z } from "zod";
import { text } from "./fields.ts";

/** حدود البحث عن الزبائن. كل حد سطر هنا */
export const CARD_LIMITS = {
  userSearchesPerMinute: "بحث الشخص في الدقيقة",
  userSearchesPerDay: "بحث الشخص في اليوم",
  merchantSearchesPerDay: "بحث التاجر في اليوم عن أرقام ليست من زبائنه",
  unusedSearchesAlert: "تنبيه الإدارة بعد بحث بلا شحنة في اليوم",
  unsavedPerDay: "عناوين زبائن غيره بلا شحنة في اليوم",
  awaitingPickup: "عناوين زبائن غيره وشحنتها لم نستلمها",
  neverPickedUp: "عناوين مرت عليها 3 أيام بلا استلام، في 30 يوماً",
} as const;
export type CardLimit = keyof typeof CARD_LIMITS;
export const CARD_LIMIT_CODES = Object.keys(CARD_LIMITS) as [CardLimit, ...CardLimit[]];
const MAX_LIMIT = 100_000;

const limit = z.number("اكتب العدد").int("اكتب عدداً بلا كسور").min(1, "أقل عدد 1").max(MAX_LIMIT);
export const customerCardSettingsSchema = z.object({
  /** عنوان زبون مسجل عند تاجر آخر. false يحصر العناوين بشحنات التاجر نفسه */
  sharesAddresses: z.boolean(),
  /** الدرجة من شحنات كل التجار. false من شحنات التاجر نفسه */
  sharesScores: z.boolean(),
  ...(Object.fromEntries(CARD_LIMIT_CODES.map((code) => [code, limit])) as Record<
    CardLimit,
    typeof limit
  >),
});
export type CustomerCardSettings = z.infer<typeof customerCardSettingsSchema>;

/** ما يُصحح في بطاقة زبون بطلبه، من تذكرته */
export const CUSTOMER_REQUESTS = {
  hide_address: "أخفِ عنوانه عن تاجر جديد عليه",
  show_address: "أظهر عنوانه من جديد",
  restart_score: "ابدأ تقييمه من اليوم",
  exclude_result: "لا تحسب هذه الشحنة في تقييمه",
  include_result: "احسب هذه الشحنة في تقييمه",
} as const;
export type CustomerRequest = keyof typeof CUSTOMER_REQUESTS;
export const CUSTOMER_REQUEST_CODES = Object.keys(CUSTOMER_REQUESTS) as [
  CustomerRequest,
  ...CustomerRequest[],
];
export const customerRequestBody = z.object({
  request: z.enum(CUSTOMER_REQUEST_CODES),
  /** لماذا، وكيف عرفنا أن الرقم له */
  note: text(400, 5),
});

export const customerPrivacySchema = z.object({
  hidesAddress: z.boolean(),
  /** يُحسب تقييمه منها. null من أول شحناته */
  scoreFrom: z.string().nullable(),
  /** شحنة هذه التذكرة خارج تقييمه */
  isExcluded: z.boolean(),
  /** ما يستطيعه القارئ الآن */
  requests: z.array(z.enum(CUSTOMER_REQUEST_CODES)),
});
export type CustomerPrivacy = z.infer<typeof customerPrivacySchema>;

export const merchantCardSchema = z.object({
  isStopped: z.boolean(),
  /** وصل حداً، فلا يُعرض له عنوان زبون غيره */
  isPaused: z.boolean(),
  /** في 30 يوماً: ما بحث عنه، وما كُشف له من عناوين زبائن غيره */
  searches: z.number().int(),
  revealed: z.number().int(),
});
export type MerchantCard = z.infer<typeof merchantCardSchema>;

export const MERCHANT_CARD_ACTIONS = ["stop", "restart", "reopen"] as const;
export type MerchantCardAction = (typeof MERCHANT_CARD_ACTIONS)[number];
export const merchantCardBody = z.object({
  action: z.enum(MERCHANT_CARD_ACTIONS),
  note: text(400, 5),
});
