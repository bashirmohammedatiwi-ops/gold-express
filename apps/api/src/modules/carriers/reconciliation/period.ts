import type { ReconcileCovers } from "@dahab/shared";

/** أيام بغداد، والاثنان داخلان فيها */
export interface Period {
  from: string;
  to: string;
  covers: ReconcileCovers;
}
