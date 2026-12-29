/** لا ينفرد واحد بباب حسابٍ مالي أو إداري: من أصدر كلمة سره أو ألغى خطوتيه لا يفعل الباقي */
import type { Tx } from "../../db/client.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";
import { readSecrets } from "../auth/secrets.ts";

export const secondPerson = () =>
  new AppError(
    409,
    "second_person",
    "أنت من نفذ الإجراء الآخر على هذا الحساب، فيجب أن ينفذ هذا شخص غيرك",
  );

/** يُنادى قبل أن يصل الحسابَ دورٌ يلزمه التحقق بخطوتين، بنقله إليه أو بتغطية */
export async function assertNotIssuer(tx: Tx, actor: Actor, userId: string): Promise<void> {
  const secrets = await readSecrets(tx, userId);
  if (secrets?.passwordIssuedBy === actor.id || secrets?.mfaResetBy === actor.id) {
    throw secondPerson();
  }
}
