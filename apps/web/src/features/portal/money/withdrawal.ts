/** هل يطلب ماله الآن؟ القاعدة نفسها في «المال» وفي الرئيسية، والسيرفر يحكم بها */
import type { OwnMoney, PayoutMethod } from "@dahab/shared";
import { formatMoment, formatMoney } from "@/lib/format";
import type { MemberNow } from "../queries";

/** open يطلبه الآن. غيرها لا، وwhy لماذا بكلام يُقرأ، أو null إذا لا شيء عنده أصلاً */
export type Withdrawal = { isOpen: true } | { isOpen: false; why: string | null };

export function withdrawalOf(money: OwnMoney, me: MemberNow): Withdrawal {
  const { available, minimum, open, destination, payeeName } = money;
  const no = (why: string | null): Withdrawal => ({ isOpen: false, why });
  if (payeeName) return no(`يستلم مالك ${payeeName} مع مال تجاره، ويدفعه لك هو.`);
  if (destination.waiting) {
    return no("سجّلت مستلماً جديداً. لا يخرج مال حتى نتصل بك على رقم عقدك ونوافق.");
  }
  if (destination.heldUntil) {
    return no(
      `تغيّر من يستلم مالك أو رقم الحساب، فلا يخرج مال قبل ${formatMoment(destination.heldUntil)}.`,
    );
  }
  if (open || available <= 0) return no(null);
  if (me.job !== "owner" && destination.receivers.length === 0) {
    return no("لم يُسجل من يستلم المال بعد. يسجله صاحب الحساب من هذه الشاشة.");
  }
  // الحساب المتوقف يأخذ ما بقي له مهما قلّ
  if (available < minimum && me.isMerchantActive) {
    return no(`أقل ما تطلبه ${formatMoney(minimum)}، فيبقى لك حتى يزيد.`);
  }
  return { isOpen: true };
}

export const wayText = (method: PayoutMethod, branchName: string): string =>
  method === "sent" ? "نرسله إليك نقداً" : `تستلمه نقداً من ${branchName}`;
