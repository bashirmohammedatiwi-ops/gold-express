import type { Placement } from "@dahab/shared";

/** المستخدم الذي ينفذ الطلب، بعد اكتمال دخوله */
export interface Actor extends Placement {
  id: string;
  fullName: string;
  branchRegionId: number | null;
  stationId: number | null;
}

export interface RequestMeta {
  ip: string;
  userAgent: string | null;
}
