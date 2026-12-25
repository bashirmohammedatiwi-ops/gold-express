import { AGREEMENT_STATE_LABELS, type AgreementState } from "@dahab/shared";
import { Badge, type Tone } from "@/components/ui";

const TONES: Record<AgreementState, Tone> = {
  pending: "warn",
  awaiting_merchant: "warn",
  upcoming: "brand",
  active: "good",
  ended: "neutral",
  rejected: "bad",
};

export const AgreementBadge = ({ state }: { state: AgreementState }) => (
  <Badge tone={TONES[state]}>{AGREEMENT_STATE_LABELS[state]}</Badge>
);
