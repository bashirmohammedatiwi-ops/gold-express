import type { DispatchArea } from "@dahab/shared";
import { Button, Dialog, FormError, Row, Rows } from "@/components/ui";
import { underText } from "@/features/couriers/main-courier";
import { api } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { type Candidate, hasRoom, roomText } from "./room-text";

export interface DispatchPlace {
  branchId: number;
  day: string;
}

/** من له مكان يأخذ ما يتسع له، والممتلئ يأخذها كلها بقرار المشرف */
export const shareOf = (candidate: Candidate, unplanned: number): number =>
  hasRoom(candidate) ? Math.min(candidate.room, unplanned) : unplanned;

/** يعطي مندوباً ما بقي من منطقة بلا مندوب */
export function useAssign({ branchId, day }: DispatchPlace, { areaId, unplanned }: DispatchArea) {
  const save = useSave((body: { courierId: string; count: number }) =>
    api("/dispatch/assign", {
      method: "POST",
      body: { branchId, day, areaId, fromCourierId: null, ...body },
    }),
  );
  return {
    ...save,
    give: (candidate: Candidate, onSuccess?: () => void) =>
      save.mutate(
        { courierId: candidate.courierId, count: shareOf(candidate, unplanned) },
        { ...(onSuccess && { onSuccess }) },
      ),
  };
}

const knows = ({ knowsArea, priority }: Candidate, areaName: string): string | false =>
  priority === null ? knowsArea && `يعرف ${areaName}` : `ترتيبه هنا ${formatNumber(priority)}`;

/** كل من يعمل في اليوم، والأنسب أولاً */
export function CandidatesDialog({
  area,
  place,
  onClose,
}: {
  area: DispatchArea;
  place: DispatchPlace;
  onClose: () => void;
}) {
  const { areaName, unplanned, candidates } = area;
  const assign = useAssign(place, area);
  return (
    <Dialog
      title={`من يأخذ ${areaName}؟`}
      description={`بلا مندوب: ${formatNumber(unplanned)}`}
      onClose={onClose}
    >
      <Rows>
        {candidates.map((candidate) => (
          <Row
            key={candidate.courierId}
            title={candidate.courierName}
            detail={[underText(candidate.mainName), roomText(candidate), knows(candidate, areaName)]
              .filter(Boolean)
              .join("، ")}
            aside={
              <Button
                variant="secondary"
                disabled={assign.isPending}
                onClick={() => assign.give(candidate, onClose)}
              >
                أعطه {formatNumber(shareOf(candidate, unplanned))}
              </Button>
            }
          />
        ))}
      </Rows>
      <FormError error={assign.error} />
    </Dialog>
  );
}
