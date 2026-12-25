import { type CourierRow, DAY_STATE_LABELS } from "@dahab/shared";
import { Badge, type Tone } from "@/components/ui";
import { isoDate } from "@/lib/format";

type State = Pick<CourierRow, "state" | "day" | "onLeave" | "isActive">;

export const isOverdue = ({ state, day }: Pick<State, "state" | "day">): boolean =>
  state !== "closed" && day !== null && day < isoDate();
/** بدأ يومه ولم يُقفله، أو بقي معه شيء من يوم سابق */
export const awaitsClosing = ({ state, day }: Pick<State, "state" | "day">): boolean =>
  state !== "closed" && day !== null;

const TONES: Record<CourierRow["state"], Tone> = {
  not_started: "neutral",
  working: "brand",
  closed: "good",
};

export function CourierBadge({ courier }: { courier: State }) {
  if (isOverdue(courier)) return <Badge tone="bad">لم يُقفل يومه السابق</Badge>;
  if (!courier.isActive) return <Badge tone="bad">متوقف</Badge>;
  if (courier.onLeave) return <Badge tone="warn">في إجازة</Badge>;
  if (courier.state === "not_started" && courier.day === null) return <Badge>لم يبدأ</Badge>;
  return <Badge tone={TONES[courier.state]}>{DAY_STATE_LABELS[courier.state]}</Badge>;
}
