import { useSave } from "@/lib/queries";
import { send } from "../api";

/** يبقى الطلب عنده ولا يأخذه المندوب، حتى يعيده */
export const useHoldBack = () =>
  useSave((body: { numbers: readonly string[]; isHeldBack: boolean }) => send("/hold-back", body));
