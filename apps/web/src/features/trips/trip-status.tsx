import { TRIP_STATUS_LABELS, type Trip, type TripStatus } from "@dahab/shared";
import { Badge, type Tone } from "@/components/ui";

const TONES: Record<TripStatus, Tone> = {
  loading: "warn",
  on_road: "brand",
  arrived: "warn",
  closed: "good",
  cancelled: "neutral",
};

export function TripBadge({ trip }: { trip: Pick<Trip, "status" | "isLate"> }) {
  return (
    <Badge tone={trip.isLate ? "bad" : TONES[trip.status]}>
      {TRIP_STATUS_LABELS[trip.status]}
      {trip.isLate && "، متأخرة"}
    </Badge>
  );
}
