/** من دخل بوابة شركة توصيل. نوع غير Actor وغير Member، فلا تقبله دالة تعمل باسم أحدهما */
import type { CarrierLink, CarrierUserJob } from "@dahab/shared";

export interface CarrierUser {
  id: string;
  fullName: string;
  phone: string;
  job: CarrierUserJob;
  carrierId: number;
  carrierName: string;
  /** الفرع الذي يحاسبها */
  branchId: number;
  link: CarrierLink;
  /** اكتمل إعدادها وبدأت تستلم */
  hasStarted: boolean;
}

/** تسجّل ما يحدث من البوابة. غيرها أخبارها من طريق آخر، فلا يصل الخبر مرتين باختلاف */
export const tellsHere = ({ link, hasStarted }: CarrierUser): boolean =>
  link === "portal" && hasStarted;
