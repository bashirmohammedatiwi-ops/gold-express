import type { Permission } from "@dahab/shared";

/** من يسند ويتابع: المخزن والمشرف، ومن يشرف على الفرع */
export const HANDOVER_WORKERS: [Permission, ...Permission[]] = [
  "shipments.store",
  "couriers.supervise",
];
export const HANDOVER_READERS: [Permission, ...Permission[]] = [
  ...HANDOVER_WORKERS,
  "branches.read",
];
