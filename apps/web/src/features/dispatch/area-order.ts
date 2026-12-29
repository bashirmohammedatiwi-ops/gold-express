import type { AreaCouriers, AreaGap } from "@dahab/shared";

export const rankedOf = ({ couriers }: Pick<AreaCouriers, "couriers">) =>
  couriers.filter(({ priority }) => priority !== null);
export const othersOf = ({ couriers }: Pick<AreaCouriers, "couriers">) =>
  couriers.filter(({ priority }) => priority === null);
/** كما في السيرفر: «بلا أولوية» لمن فيها مندوب، وغيرها «بلا مندوب» */
export const hasGap = (area: AreaCouriers, gap: AreaGap): boolean =>
  gap === "no_courier"
    ? area.couriers.length === 0
    : area.couriers.length > 0 && rankedOf(area).length === 0;
