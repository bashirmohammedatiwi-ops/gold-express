/**
 * من ينفذ الطلب عند التاجر: موظفه من تطبيقه، أو نظامه بمفتاح ربط.
 * نوع غير Actor، فلا تقبله دالة تعمل باسم موظف في الشركة
 */
import type { Governorate, Membership } from "@dahab/shared";

export interface Member extends Membership {
  id: number;
  fullName: string;
  /** لمفتاح الربط هاتف صاحب الحساب، لأن من نتصل به هو */
  phone: string;
  merchantId: number;
  merchantName: string;
  /** الفرع الذي يحاسب التاجر */
  branchId: number;
  /** التاجر الموقوف يتابع فريقه الجاري ولا ينشئ جديداً */
  isMerchantActive: boolean;
  /** لم توافق الإدارة على تفعيل حساب صاحبه بعد */
  isHeld: boolean;
  discountPerShipment: number;
  discountPerDay: number;
}

export const worksIn = ({ governorates }: Member, governorate: Governorate): boolean =>
  governorates.length === 0 || governorates.includes(governorate);

/** دخل بهاتفه، لا بمفتاح */
export interface SignedMember extends Member {
  personId: string;
}
