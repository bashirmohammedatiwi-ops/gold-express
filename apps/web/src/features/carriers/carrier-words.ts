/** كلمات شركات التوصيل على الشاشة: من يدفع لمن، وحال ربطها، وعدد ما ينتظر معناه */
import type { CarrierRow } from "@dahab/shared";
import type { Tone } from "@/components/ui";
import { formatNumber } from "@/lib/format";

/** لا يُكتب مبلغ بالسالب: نقول من يدفع */
export const whoPays = (net: number): string =>
  net > 0 ? "تدفع لنا" : net < 0 ? "ندفع لها" : "الحساب متساوٍ";
export const netText = (net: number): string =>
  net === 0 ? "0" : `${formatNumber(Math.abs(net))} ${net > 0 ? "لنا" : "لها"}`;

type Linked = Pick<CarrierRow, "state" | "link" | "linkError">;
export function linkBadge({ state, link, linkError }: Linked): { tone: Tone; text: string } {
  if (state === "setup") return { tone: "warn", text: "لم يكتمل إعدادها" };
  if (state === "stopped") return { tone: "neutral", text: "أوقفناها" };
  if (state === "full") return { tone: "bad", text: "متوقفة، بلغت حدها" };
  if (linkError) return { tone: "bad", text: "نظامها لا يجيب" };
  return link === "manual"
    ? { tone: "neutral", text: "بلا نظام، بالمسح" }
    : { tone: "good", text: "يعمل" };
}

/** «حالة واحدة»، «حالتان»، «3 حالات»، «11 حالة» */
export function countedStatuses(count: number): string {
  if (count === 1) return "حالة واحدة";
  if (count === 2) return "حالتان";
  return `${formatNumber(count)} ${count <= 10 ? "حالات" : "حالة"}`;
}
