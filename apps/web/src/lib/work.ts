import { can, type Me, type Permission } from "@dahab/shared";

/** يعمل بيده في هذا الفرع. من يرى فروعاً كثيرة يتابع ولا يمسح */
export const worksAt = (me: Me["user"], branchId: number, permission: Permission): boolean =>
  me.branchId === branchId && can(me, permission);
