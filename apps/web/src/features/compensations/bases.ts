import { COMPENSATION_BASES } from "@dahab/shared";

/** كيف يُحسب تعويض البضاعة. الأجرة تُعاد بأسبابها وحدها */
const { fee: _, ...goods } = COMPENSATION_BASES;
export const GOODS_BASES = goods;
