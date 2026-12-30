/** من يدفع لمن بكلام الشركة. لا يُكتب مبلغ بالسالب */
import type { PortalAccount } from "@dahab/shared";

export const netOf = ({ youOwe, weOwe }: Pick<PortalAccount, "youOwe" | "weOwe">): number =>
  youOwe - weOwe;
export function whoPaysWhom(account: Pick<PortalAccount, "youOwe" | "weOwe">): string {
  const net = netOf(account);
  if (net === 0) return "الحساب متساوٍ";
  return net > 0 ? "تدفعون لنا" : "ندفع لكم";
}
