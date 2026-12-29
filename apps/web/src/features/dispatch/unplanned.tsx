"use client";

import { counted, type DispatchArea } from "@dahab/shared";
import { MapPinOff } from "lucide-react";
import { useState } from "react";
import { Button, Callout, FormError } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { CandidatesDialog, type DispatchPlace, shareOf, useAssign } from "./candidates";
import { roomText } from "./room-text";

interface Props {
  area: DispatchArea;
  /** أين تُوزع. undefined لمن يقرأ ولا يوزع */
  place: DispatchPlace | undefined;
}

const NOBODY = "لا يوجد مندوب يعمل في هذا اليوم.";

/** منطقة لا يعرفها أحد، فلا يوزعها النظام وحده وتنتظر المشرف */
export const UnknownArea = ({ area, place }: Props) => {
  const [best] = area.candidates;
  return (
    <Callout
      icon={MapPinOff}
      title={`${counted(area.unplanned, "shipment")} في «${area.areaName}» بلا مندوب يعرفها`}
      detail={best ? `الأنسب: ${best.courierName}، ${roomText(best)}` : NOBODY}
      actions={place && best && <Choices area={area} place={place} isMain />}
    />
  );
};

/** ما بقي من المنطقة بلا مندوب، داخل بطاقتها */
export const UnplannedPart = ({ area, place }: Props) => {
  const [best] = area.candidates;
  return (
    <div className="rounded-control bg-sand p-3.5">
      {/* الاسم هو القرار. والعدد في رأس البطاقة وعلى الزر، فلا يُقال هنا إلا إن أخذ مندوب بعضها */}
      <p className="font-semibold">{best ? `الأنسب: ${best.courierName}` : NOBODY}</p>
      <p className="text-xs">
        {[
          area.unplanned < area.count && `بلا مندوب: ${formatNumber(area.unplanned)}`,
          best && roomText(best),
        ]
          .filter(Boolean)
          .join("، ")}
      </p>
      {place && best && (
        <div className="mt-2.5 flex flex-wrap gap-2">
          <Choices area={area} place={place} />
        </div>
      )}
    </div>
  );
};

/** الأنسب بضغطة، وغيره من القائمة */
function Choices({
  area,
  place,
  isMain = false,
}: {
  area: DispatchArea;
  place: DispatchPlace;
  isMain?: boolean;
}) {
  const [choosing, setChoosing] = useState(false);
  const assign = useAssign(place, area);
  const [best, ...others] = area.candidates;
  if (!best) return null;
  return (
    <>
      <Button
        variant={isMain ? "primary" : "secondary"}
        busy={assign.isPending}
        aria-label={`أعط ${best.courierName} ${shareOf(best, area.unplanned)} من ${area.areaName}`}
        onClick={() => assign.give(best)}
      >
        أعطه {formatNumber(shareOf(best, area.unplanned))}
      </Button>
      {others.length > 0 && (
        <Button
          variant={isMain ? "secondary" : "quiet"}
          aria-label={`مندوب آخر لمنطقة ${area.areaName}`}
          onClick={() => setChoosing(true)}
        >
          مندوب آخر
        </Button>
      )}
      <FormError error={assign.error} />
      {choosing && (
        <CandidatesDialog area={area} place={place} onClose={() => setChoosing(false)} />
      )}
    </>
  );
}
