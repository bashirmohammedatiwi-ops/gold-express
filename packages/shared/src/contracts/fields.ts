/** حقول تتكرر في أكثر من طلب: النصوص والهواتف والأرقام والمبالغ */
import { z } from "zod";
import { dayOfText } from "../day-text.ts";
import { GOVERNORATE_CODES } from "../governorates.ts";
import { normalizeIraqiMobile, toLatinDigits } from "../phone.ts";

/** محارف التحكم والمحارف الناقصة لا تقبلها القاعدة، والمخفية تنتج أسماء تبدو فارغة أو مكررة */
const HIDDEN = /[\p{Cc}\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/gu;
const clean = (value: string) =>
  value
    .toWellFormed()
    .replace(HIDDEN, (char) => (/[\n\t]/.test(char) ? char : ""))
    .trim();
/** نص يكتبه أحد ويُحفظ. من يريد رسالة غير المعتادة يضيف حدوده */
export const writtenText = () => z.string().overwrite(clean);

export const text = (max: number, min = 1) =>
  writtenText()
    .min(min, min === 1 ? "هذا الحقل مطلوب" : `أقل طول ${min} أحرف`)
    .max(max, `أقصى طول ${max} حرفاً`);

export const phoneSchema = z.string().transform((value, ctx) => {
  const phone = normalizeIraqiMobile(value);
  if (phone) return phone;
  ctx.addIssue({ code: "custom", message: "رقم الموبايل غير صحيح، مثال: 07701234567" });
  return z.NEVER;
});

/** هاتف اختياري يقبل الأرضي أيضاً */
export const contactPhone = z
  .string()
  .trim()
  .transform((v) => toLatinDigits(v).replace(/[\s\-()]/g, ""))
  .refine((v) => v === "" || /^\+?\d{6,15}$/.test(v), "رقم الهاتف غير صحيح")
  .transform((v) => (v === "" ? null : v))
  .nullable();

/** رقم طوارئ قصير، ولا يُطلب كهاتف كامل */
export const emergencyNumber = z
  .string()
  .trim()
  .transform(toLatinDigits)
  .refine((v) => v === "" || /^\d{3,5}$/.test(v), "رقم الطوارئ من 3 إلى 5 أرقام")
  .transform((v) => v || null)
  .nullable();

export const optionalText = (max: number) =>
  writtenText()
    .max(max, `أقصى طول ${max} حرفاً`)
    .transform((v) => (v === "" ? null : v))
    .nullable();

/** نص بحث حر */
export const searchText = writtenText().max(80).optional();

/** أكبر رقم يقبله عمود integer في القاعدة */
const MAX_ID = 2_147_483_647;
export const id = z.number().int().positive().max(MAX_ID);
/** الرقم نفسه عندما يصل نصاً في العنوان */
export const idText = z.coerce.number().int().positive().max(MAX_ID);
export const idParam = z.object({ id: idText });
export const uuidParam = z.object({ id: z.uuid() });

/** المبالغ أعداد صحيحة بالدينار */
export const MAX_AMOUNT = 1_000_000_000;
export const MAX_DOLLARS = 1_000_000;
export const amount = z
  .number("اكتب المبلغ")
  .int("المبلغ بالدينار بلا كسور")
  .min(0, "المبلغ لا يكون سالباً")
  .max(MAX_AMOUNT, "المبلغ كبير جداً");
/** دولارات صحيحة بلا سنتات، كما تُعدّ في الصندوق */
export const dollars = z
  .number("اكتب المبلغ")
  .int("المبلغ بالدولار بلا كسور")
  .min(0, "المبلغ لا يكون سالباً")
  .max(MAX_DOLLARS, "المبلغ كبير جداً");
/** مبلغ في رابط */
export const amountText = z.coerce.number().int().min(0).max(MAX_AMOUNT);
/** من دولار واحد، فلا يختار ما لا دولار فيه */
export const dollarsText = z.coerce.number().int().min(1).max(MAX_DOLLARS);

/**
 * يوم في رابط: 2026-01-31، أو today، أو today-6 قبله بستة أيام.
 * بحث محفوظ عن «اليوم» يبقى عن اليوم كلما فُتح.
 */
export const dayText = z
  .union([z.iso.date(), z.string().regex(/^today(-\d{1,3})?$/)], "اختر اليوم")
  .transform((day) => dayOfText(day));

export const governorate = z.enum(GOVERNORATE_CODES, "اختر المحافظة");

/** موافقة على ما أعدّه غيرك أو رفضه */
export const decisionBody = z.object({
  approve: z.boolean(),
  /** إلزامية عند الرفض */
  note: optionalText(400),
});

export const instant = z.iso.datetime({ offset: true, message: "التاريخ غير صحيح" });

const CLOCK_ENDS = Date.UTC(2100, 0, 1);
/** ساعة هاتف: قد ترجع إلى 1970 إذا فرغت بطاريته، وما خارج هذا المدى ليس ساعة */
export const phoneClock = instant.refine(
  (at) => Date.parse(at) >= 0 && Date.parse(at) < CLOCK_ENDS,
  { message: "ساعة الهاتف غير صحيحة" },
);
