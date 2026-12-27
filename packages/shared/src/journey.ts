/** خطوات الشحنة من يد التاجر إلى يد الزبون، كما يراها الموظف والزبون */
import type { Status } from "./shipment.ts";

export const JOURNEY_STEPS = ["الاستلام", "المخزن", "بين الفروع", "التوصيل", "التسليم"] as const;
export const BETWEEN_BRANCHES = 2;
export const LAST_STEP = JOURNEY_STEPS.length - 1;

const STEP_OF: Record<Status, number> = {
  new: 0,
  picked_up: 0,
  at_warehouse: 1,
  in_transit: BETWEEN_BRANCHES,
  out_for_delivery: 3,
  delivered: LAST_STEP,
  partially_delivered: LAST_STEP,
  returned: 0,
  lost: 0,
  cancelled: 0,
};

/** hasArrived: في مخزن فرع وجهتها بعد أن غادرت غيره، فقد عبرت النقل */
export const journeyStep = (status: Status, hasArrived: boolean): number =>
  status === "at_warehouse" && hasArrived ? BETWEEN_BRANCHES : STEP_OF[status];
