import type { DispatchArea } from "@dahab/shared";
import { formatNumber } from "@/lib/format";

export type Candidate = DispatchArea["candidates"][number];

/** يأخذ بلا قرار: تتسع له حمولته ونقده */
export const hasRoom = ({ room, cashFull }: Candidate): boolean => room > 0 && !cashFull;

export const roomText = ({ room, cashFull }: Candidate): string => {
  if (room === 0) return "وصل حمولته";
  return cashFull ? "وصل حد نقده" : `له مكان لـ ${formatNumber(room)}`;
};
