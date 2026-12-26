import type { Trip } from "@dahab/shared";
import { counted } from "@dahab/shared";
import { type Figure, Headline } from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";

/** العدد الذي يهم الآن: ما حُمّل قبل الانطلاق، وما وصل بعده */
export function TripFigures({ trip }: { trip: Trip }) {
  const hasLeft = trip.leftAt !== null;
  const figures: Figure[] = [
    trip.arrivedAt
      ? { label: "وصلت", value: formatMoment(trip.arrivedAt) }
      : { label: "موعد الوصول", value: formatMoment(trip.expectedAt), isAlert: trip.isLate },
  ];
  if (trip.leftAt) figures.unshift({ label: "انطلقت", value: formatMoment(trip.leftAt) });
  if (trip.missing > 0) {
    figures.push({ label: "ناقصة", value: formatNumber(trip.missing), isAlert: true });
  }
  return (
    <Headline
      value={formatNumber(hasLeft ? trip.arrived : trip.loaded)}
      label={hasLeft ? `وصلت من ${counted(trip.loaded, "shipment", "object")}` : "شحنة حُمّلت فيها"}
      figures={figures}
    />
  );
}
