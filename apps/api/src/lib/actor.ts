import type { Place, RoleGiver } from "@dahab/shared";

/** المستخدم الذي ينفذ الطلب، بعد اكتمال دخوله */
export interface Actor extends Place, RoleGiver {
  id: string;
  fullName: string;
  role: string;
  branchRegionId: number | null;
  stationId: number | null;
  /** يقرأ لملف طلب فيه الهواتف كاملة. الشاشات لا تظهرها كاملة لأحد */
  seesPhones?: true;
}

export interface RequestMeta {
  ip: string;
  userAgent: string | null;
}
