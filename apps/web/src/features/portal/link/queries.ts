import type { Intake, KeyList, KeyLog, MerchantKey, Webhook } from "@dahab/shared";
import { queryOptions } from "@tanstack/react-query";
import type { DotTone } from "@/components/ui";
import { formatMoment } from "@/lib/format";
import { LIVE } from "@/lib/work-queries";
import { own } from "../api";

export const ownKeysQuery = queryOptions({
  queryKey: ["own-keys"],
  queryFn: () => own<KeyList>("/keys"),
  ...LIVE,
});
export const webhookQuery = (id: number) =>
  queryOptions({
    queryKey: ["own-key-webhook", id],
    queryFn: () => own<Webhook | null>(`/keys/${id}/webhook`),
    ...LIVE,
  });
export const keyLogQuery = (id: number) =>
  queryOptions({
    queryKey: ["own-key-log", id],
    queryFn: () => own<KeyLog>(`/keys/${id}/log`),
    ...LIVE,
  });
/** ينتظر أول طلب من نظامه وهو أمام الشاشة، فيظهر خلال ثوانٍ */
const WHILE_TRYING = 5_000;
export const intakeQuery = (id: number) =>
  queryOptions({
    queryKey: ["own-key-intake", id],
    queryFn: () => own<Intake | null>(`/keys/${id}/intake`),
    refetchInterval: WHILE_TRYING,
  });

/** لا يعود وحده، فيُقال في الرئيسية. توقف التجريبي ينتظر حتى يفتح صاحبه الربط */
export const isStopped = ({ mode, pausedAt, webhook }: MerchantKey): boolean =>
  mode === "live" && (pausedAt !== null || webhook === "paused");

/** حال الربط الآن بجملة */
export function stateOf(key: MerchantKey): { tone: DotTone; text: string } {
  if (key.pausedAt) return { tone: "bad", text: "أوقفناه مؤقتاً لاستعمال غير معتاد" };
  if (key.isPartner) return { tone: "good", text: `منذ ${formatMoment(key.createdAt)}` };
  if (key.webhook === "paused") {
    return { tone: "bad", text: "توقفت إشعاراته: سيرفرك لا يستقبل" };
  }
  if (key.webhook === "down") return { tone: "warn", text: "سيرفرك لا يستقبل الإشعارات الآن" };
  if (key.lastUsedAt) {
    return { tone: "good", text: `آخر استعمال: ${formatMoment(key.lastUsedAt)}` };
  }
  return { tone: "none", text: "لم يُستعمل بعد" };
}
