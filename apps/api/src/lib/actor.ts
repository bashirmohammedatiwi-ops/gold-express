import type { Currency, Place, RoleGiver } from "@dahab/shared";

/** المستخدم الذي ينفذ الطلب، بعد اكتمال دخوله */
export interface Actor extends Place, RoleGiver {
  id: string;
  fullName: string;
  role: string;
  branchRegionId: number | null;
  stationId: number | null;
  /** يقرأ لملف طلب فيه الهواتف كاملة. الشاشات لا تظهرها كاملة لأحد */
  seesPhones?: true;
  /** عملة ما يطلبه الآن. بلا اختيار: الدينار */
  currency?: Currency;
}

/** من يُكتب السطر باسمه. موظف التاجر لا حساب له عندنا، فرقمه من فريقه، والزبون بلا رقم */
export interface Signer {
  id: string | null;
  fullName: string;
  memberId?: number;
}
export const signerOf = ({ id, fullName }: { id: number; fullName: string }): Signer => ({
  id: null,
  fullName,
  memberId: id,
});

export interface RequestMeta {
  ip: string;
  userAgent: string | null;
}
