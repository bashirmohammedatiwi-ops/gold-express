/** موظف التاجر الذي ينفذ الطلب. نوع غير Actor، فلا تقبله دالة تعمل باسم موظف في الشركة */
import type { Membership } from "@dahab/shared";

export interface Member extends Membership {
  id: number;
  personId: string;
  fullName: string;
  phone: string;
  merchantId: number;
  merchantName: string;
  /** الفرع الذي يحاسب التاجر */
  branchId: number;
  /** التاجر الموقوف يتابع فريقه الجاري ولا ينشئ جديداً */
  isMerchantActive: boolean;
  onlyOwn: boolean;
  discountPerShipment: number;
  discountPerDay: number;
}
