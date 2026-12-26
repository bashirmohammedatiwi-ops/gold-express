/** إدارة مفاتيح الربط من تطبيق التاجر */
import { z } from "zod";
import {
  KEY_MODES,
  KEY_POWERS,
  KEY_WORK_NAMES,
  MOST_KEY_ADDRESSES,
  mayOpen,
} from "../merchant-keys.ts";
import { id, text } from "./fields.ts";
import { memberStoreSchema, phoneCode } from "./merchant-team.ts";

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
    code: phoneCode.optional(),
  })
  .superRefine(({ work, powers, storeIds }, ctx) => {
    if (!powers.every((power) => mayOpen(work, power))) {
      ctx.addIssue({ code: "custom", path: ["powers"], message: "ليست من عمل هذا المفتاح" });
    }
    if (storeIds !== null && (work === "accounts" || powers.includes("money.use"))) {
      ctx.addIssue({ code: "custom", path: ["storeIds"], message: "المال للحساب كله، لا لمتجر" });
    }
  });
export const keyReplaceBody = z.object({ code: phoneCode.optional() });

export const merchantKeySchema = z.object({
  id,
  name: z.string(),
  mode: z.enum(KEY_MODES),
  work: z.enum(KEY_WORK_NAMES),
  powers: z.array(z.enum(KEY_POWERS)),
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
});
export type MerchantKey = z.infer<typeof merchantKeySchema>;
/** المفتاح كاملاً. يظهر في هذا الجواب وحده، ولا نحفظ إلا بصمته */
export const newKeySchema = z.object({ key: merchantKeySchema, secret: z.string() });
export type NewKey = z.infer<typeof newKeySchema>;
