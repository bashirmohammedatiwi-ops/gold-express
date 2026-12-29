/**
 * مفاتيح الربط: نظام التاجر يعمل عندنا باسم مفتاح، وللمفتاح عمل ومتاجر كموظف في فريقه.
 * لذلك لا يستطيع ما لا يستطيعه صاحبه، وتعزله القاعدة كما تعزل الموظف.
 */
import type { MemberJob, OptionalPower } from "./merchant-team.ts";

/** التجريبي لا يصل إلى شحنة حقيقية، ولا تدخل شحناته مخزناً ولا حساباً */
export const KEY_MODES = ["test", "live"] as const;
export type KeyMode = (typeof KEY_MODES)[number];
export const KEY_MODE_LABELS: Record<KeyMode, string> = { test: "تجريبي", live: "حقيقي" };

interface KeyWork {
  label: string;
  text: string;
  /** عمل الموظف الذي يساويه */
  job: MemberJob;
  powers: readonly OptionalPower[];
  /** مغلقة حتى يفتحها صاحب الحساب بنفسه */
  optional: readonly OptionalPower[];
}
export const KEY_WORKS = {
  store: {
    label: "متجر أو نظام طلبات",
    text: "ينشئ الشحنات ويعدّلها ويطبع ملصقها، ويرى أجرتها وقضاياها. وإذا كان لكل متاجرك يفتح متجراً جديداً",
    job: "store_manager",
    powers: ["fee.read", "claims.open"],
    optional: ["money.use", "amount.approve"],
  },
  accounts: {
    label: "محاسبة",
    text: "يقرأ الكشوف والرصيد، ولا يرى الزبائن",
    job: "accountant",
    powers: ["money.use", "fee.read"],
    optional: [],
  },
  view: {
    label: "متابعة فقط",
    text: "يقرأ حال الشحنات، ولا ينشئ ولا يغيّر",
    job: "viewer",
    powers: [],
    optional: ["fee.read"],
  },
} as const satisfies Record<string, KeyWork>;
export type KeyWorkName = keyof typeof KEY_WORKS;
export const KEY_WORK_NAMES = Object.keys(KEY_WORKS) as [KeyWorkName, ...KeyWorkName[]];
export const KEY_POWERS = [
  "fee.read",
  "money.use",
  "amount.approve",
] as const satisfies readonly OptionalPower[];
export type KeyPower = (typeof KEY_POWERS)[number];
export const KEY_POWER_LABELS: Record<KeyPower, string> = {
  "fee.read": "رؤية الأجرة",
  "money.use": "قراءة الكشوف والرصيد",
  "amount.approve": "الموافقة على تخفيض المبلغ ضمن الحد",
};

/** ما لا يدخل في عمل المفتاح لا يُفتح له */
export const mayOpen = (work: KeyWorkName, power: KeyPower): boolean =>
  (KEY_WORKS[work].optional as readonly OptionalPower[]).includes(power);

export const MOST_KEYS = 10;
/** بعد التبديل يعمل القديم والجديد معاً، فلا يتوقف المتجر حتى يُنقل الجديد إليه */
export const OLD_KEY_HOURS = 24;
/** لكل حساب مهما كثرت مفاتيحه */
export const KEY_REQUESTS_PER_MINUTE = 120;
export const MOST_KEY_ADDRESSES = 20;
