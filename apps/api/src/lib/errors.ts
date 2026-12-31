import type { OtherTrip, ParcelChoice } from "@dahab/shared";

export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string> | undefined;
  /** يختار المستخدم منها ويعيد الطلب */
  choices?: ParcelChoice[];
  /** الرحلة التي فيها ما مُسح، ويُسأل هل يستلمه منها */
  otherTrip?: OtherTrip;

  constructor(status: number, code: string, message: string, fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export const unauthenticated = () =>
  new AppError(401, "unauthenticated", "انتهت الجلسة، سجّل الدخول مرة ثانية");
export const forbidden = (message = "لا تملك صلاحية لهذا الإجراء") =>
  new AppError(403, "forbidden", message);
/** خارج النطاق يظهر كأنه غير موجود، فلا نكشف وجوده */
export const notFound = (what = "السجل") =>
  new AppError(404, "not_found", `${what} غير ${/^\S+ة( |$)/.test(what) ? "موجودة" : "موجود"}`);
export const invalidField = (field: string, message: string) =>
  new AppError(422, "invalid", message, { [field]: message });

export const caseAlreadyOpen = () =>
  new AppError(409, "already_reported", "توجد قضية مفتوحة من النوع نفسه لهذه الشحنة.");

const UNIQUE_MESSAGES: Record<string, [field: string, message: string]> = {
  users_phone_unique: ["phone", "رقم الموبايل مستعمل في حساب آخر"],
  branches_code_unique: ["code", "رمز الفرع مستعمل"],
  branches_name_unique: ["name", "يوجد فرع بهذا الاسم"],
  branch_routes_way_unique: ["toBranchId", "المسار بين هذين الفرعين مضاف"],
  stations_branch_name: ["name", "توجد محطة بهذا الاسم في الفرع"],
  areas_governorate_name: ["name", "توجد منطقة بهذا الاسم في المحافظة"],
  merchants_phone_unique: ["phone", "رقم الموبايل مستعمل لتاجر آخر"],
  merchant_members_phone: ["phone", "هذا الرقم موجود في فريقك. إذا كان موقوفاً فأعده"],
  stores_merchant_name: ["name", "للتاجر متجر بهذا الاسم"],
  agreement_rates_target: ["rates", "سعران للوجهة نفسها في الاتفاق"],
  price_list_links_one_pending: ["priceListId", "لهذا التاجر طلب ينتظر الموافقة"],
  partner_commissions_one_waiting: ["value", "لهذا الشريك عمولة تنتظر الموافقة"],
  price_requests_one_pending: ["fee", "لهذه الوجهة سعر ينتظر الموافقة"],
  floor_requests_one_pending: ["minFee", "لهذه الوجهة حد ينتظر الموافقة"],
  reasons_label: ["label", "يوجد سبب بهذا الاسم"],
  holidays_day_branch: ["day", "هذا اليوم عطلة مسجلة"],
  price_lists_name_unique: ["name", "توجد قائمة بهذا الاسم"],
  shipments_merchant_reference: ["reference", "رقم الوصل مستعمل لشحنة أخرى في هذا المتجر"],
  test_shipments_reference: ["reference", "رقم الطلب مستعمل لشحنة تجريبية أخرى"],
  roles_label_unique: ["label", "يوجد دور بهذا الاسم"],
  regions_name_unique: ["name", "يوجد إقليم بهذا الاسم"],
};

/** منعته القاعدة وحدها. الفحص الشامل يبحث عنه: دور من أدوارنا لا يصل إليه أبداً */
export const GUARDED = "guarded";

interface Refusal {
  code?: string;
  constraint?: string;
  message?: string;
}
const refusalIn = (error: unknown): Refusal =>
  ((error instanceof Error && error.cause) || error || {}) as object;

/** ما رفضته القاعدة لأن ما أُرسل لا يصح. غيره عطل عندنا */
export function fromDatabase(
  error: unknown,
  log: { warn: (error: unknown, message: string) => void },
): AppError | null {
  const taken = fromUniqueViolation(error);
  const { code, message } = refusalIn(error);
  // عملان معاً على الشيء نفسه، أوقفت القاعدة أحدهما. إعادته تنجح
  if (code === "40P01") {
    log.warn(error, "a deadlock was broken");
    return new AppError(503, "busy", "شخص آخر يغيّر الشيء نفسه الآن. أعد المحاولة");
  }
  // دور أضافته الشركة بصلاحية أوسع من نطاقه: السيرفر سمح له والقاعدة منعته، وهي الأدق
  if (code === "42501" || message === "not allowed") {
    log.warn(error, "the database refused what the route allowed");
    return new AppError(403, GUARDED, "هذا العمل خارج نطاق عملك");
  }
  if (taken || code !== "23503") return taken;
  // قد يكون الرقم الناقص مما نكتبه نحن لا مما اختاره، فيبقى له أثر
  log.warn(error, "a row that does not exist was referenced");
  return new AppError(422, "invalid", "اخترت شيئاً غير موجود. حدّث الصفحة واختر ثانية");
}

/** يحوّل تعارض القيم الفريدة إلى رسالة على الحقل الصحيح */
export function fromUniqueViolation(error: unknown): AppError | null {
  const { code, constraint } = refusalIn(error);
  if (code === "23505" && constraint === "cases_one_open") return caseAlreadyOpen();
  const known = code === "23505" && constraint ? UNIQUE_MESSAGES[constraint] : undefined;
  return known ? new AppError(409, "conflict", known[1], { [known[0]]: known[1] }) : null;
}
