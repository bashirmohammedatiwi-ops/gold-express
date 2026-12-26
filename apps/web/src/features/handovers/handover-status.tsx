import {
  HANDOVER_STATUSES,
  type HandoverRow,
  type HandoverStatus,
  PICKUP_STATUSES,
  type Pickup,
  type PickupStatus,
} from "@dahab/shared";
import { Badge, type Tone } from "@/components/ui";

const PICKUP_TONES: Record<PickupStatus, Tone> = {
  waiting: "warn",
  assigned: "brand",
  on_way: "brand",
  done: "good",
  cancelled: "neutral",
};
export const PickupBadge = ({ pickup: { status, isLate } }: { pickup: Pickup }) => (
  <Badge tone={isLate ? "bad" : PICKUP_TONES[status]}>
    {PICKUP_STATUSES[status]}
    {isLate && "، متأخر"}
  </Badge>
);

const HANDOVER_TONES: Record<HandoverStatus, Tone> = {
  counting: "brand",
  confirming: "warn",
  done: "good",
  cancelled: "neutral",
};
export const HandoverBadge = ({
  handover: { status, notReceived, flawed },
}: {
  handover: Pick<HandoverRow, "status" | "notReceived" | "flawed">;
}) => (
  <Badge tone={notReceived + flawed > 0 ? "bad" : HANDOVER_TONES[status]}>
    {HANDOVER_STATUSES[status]}
    {notReceived + flawed > 0 && "، وفيه خلاف"}
  </Badge>
);

export const confirmerOf = ({
  confirmedByName,
  byApp,
}: Pick<HandoverRow, "confirmedByName" | "byApp">): string | null =>
  byApp === false ? `${confirmedByName}، بلا تطبيق` : confirmedByName;
