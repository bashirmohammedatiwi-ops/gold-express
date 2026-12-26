import { OUTAGE_FAILURES, type WebhookState } from "@dahab/shared";
import type { webhooks } from "../../db/schema/index.ts";

type Row = Pick<typeof webhooks.$inferSelect, "pausedAt" | "failures" | "lastOkAt">;

/** هل يصل نظام التاجر ما نرسله الآن */
export function stateOfWebhook({ pausedAt, failures, lastOkAt }: Row): WebhookState {
  if (pausedAt) return "paused";
  if (failures >= OUTAGE_FAILURES) return "down";
  return lastOkAt ? "works" : "new";
}
