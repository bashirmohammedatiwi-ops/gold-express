/** ما يشترك به كل مصدر للتأكيد: ما يُعمل بالحضور وحده، وشكل الرمز، ومن ينتظر موافقتنا */
import { sixDigits } from "@dahab/shared";
import { and, eq, isNotNull } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { merchantMembers, merchants } from "../../db/schema/index.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import type { CodePurpose } from "./code-limits.ts";

/** ما لا يثبته إلا رمز برسالة: كلمة منسية، ورقم جديد، ومبلغ يسمعه في مكالمة وليس مكتوباً مع الرمز */
const IN_PERSON: Partial<Record<CodePurpose, string>> = {
  password: "الكلمة المؤقتة يعطيها صاحب الحساب لموظفه، والفرع لصاحب الحساب",
  amount_change: "الرسائل مغلقة. قل له أن يوافق من تطبيقه، ولا تطلب منه رمزاً",
  new_phone: "يُنقل الحساب إلى رقم آخر بحضورك في الفرع ومعك هويتك",
  carrier_password: "الرسائل مغلقة. اطلب كلمة مؤقتة من مدير شركتك أو من ذهب اكسبرس",
};
export function assertNotInPerson(purpose: CodePurpose): void {
  const refusal = IN_PERSON[purpose];
  if (refusal) throw new AppError(409, "in_person", refusal);
}

/** الحقل نفسه يقبل كلمة السر حين تكون هي التأكيد، فالشكل يُفحص عند من ينتظر رمزاً */
export function codeIn(typed: string): string {
  const code = sixDigits(typed);
  if (!code) throw invalidField("code", "الرمز 6 أرقام");
  return code;
}

/** أي حساب يملكه هذا الرقم ولم توافق عليه الإدارة */
export const isWaitingForUs = async (tx: Tx, phone: string): Promise<boolean> => {
  const [held] = await tx
    .select({ id: merchants.id })
    .from(merchantMembers)
    .innerJoin(merchants, eq(merchants.id, merchantMembers.merchantId))
    .where(
      and(
        eq(merchantMembers.phone, phone),
        eq(merchantMembers.job, "owner"),
        isNotNull(merchants.ownerHeldAt),
      ),
    )
    .limit(1);
  return held !== undefined;
};
