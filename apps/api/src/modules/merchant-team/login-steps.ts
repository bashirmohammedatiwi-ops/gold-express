/** ما بين كلمة السر الصحيحة والدخول: كلمة بدل المؤقتة، وتطبيق المصادقة لصاحب الحساب */
import type { MemberLogin } from "@dahab/shared";
import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { merchantActivations, merchantPeople } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { hashPassword } from "../../lib/crypto.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import type { AppCodes, Person } from "./app-codes.ts";
import { claimAccounts } from "./joining.ts";
import { forgetDevices } from "./member-sessions.ts";
import { isOwnerAlready } from "./new-devices.ts";
import type { PhoneCodes } from "./phone-codes.ts";
import { onDevice, onNewDevice, ownsAccount, type SignedIn } from "./sign-in.ts";

/** device رمز يُحفظ في جهاز ينتظر الموافقة، فيُعرف حين يعيد الدخول */
export type LoginStep = { token: null; answer: MemberLogin; device?: string | null };

export const stepOf = ({ from }: PhoneCodes, left: Partial<MemberLogin> = {}): LoginStep => ({
  token: null,
  answer: {
    needsCode: false,
    needsPassword: false,
    linksApp: false,
    setup: null,
    needsApproval: false,
    codeFrom: from,
    ...left,
  },
});

/** عرفها غيره، فلا يدخل بها أحد مرتين */
export async function replaceTemporary(
  db: Db,
  { id, passwordHash: given }: Person,
  { password, newPassword }: { password: string; newPassword: string },
): Promise<void> {
  if (newPassword === password) throw invalidField("newPassword", "اختر كلمة غير المؤقتة");
  const passwordHash = await hashPassword(newPassword);
  await db.asSystem(async (tx) => {
    const replaced = await tx
      .update(merchantPeople)
      .set({ passwordHash, temporaryUntil: null })
      .where(and(eq(merchantPeople.id, id), eq(merchantPeople.passwordHash, given)))
      .returning({ id: merchantPeople.id });
    // أُعطي كلمة أخرى في هذه اللحظة، أو بدّلها طلب قبل هذا
    if (replaced.length === 0) throw new AppError(409, "temporary_ended", "تبدلت الكلمة المؤقتة");
    await forgetDevices(tx, id);
  });
}

/** صاحب الحساب يدخل من جهاز جديد برمز تطبيقه، ويربطه أول مرة. الموظف تكفيه كلمته: لا يملك صلاحية مال */
export async function appStep(
  db: Db,
  codes: AppCodes,
  person: Person,
  { known, code }: { known: string | null; code: string | undefined },
  meta: RequestMeta,
): Promise<SignedIn | LoginStep> {
  const { phone } = person;
  if (person.totpConfirmedAt) {
    if (known) {
      return db.asSystem(async (tx) => {
        // حساب آخر فُتح له بعد أن فعّل حسابه الأول
        await claimAccounts(tx, person, meta);
        return onDevice(tx, person, known);
      });
    }
    if (code === undefined) return stepOf(codes, { needsCode: true });
    await codes.assertRight(phone, "device", code);
    return db.asSystem(async (tx) => {
      await codes.spend(tx, phone, "device", code);
      await claimAccounts(tx, person, meta);
      return onNewDevice(tx, person, meta);
    });
  }
  return db.asSystem(async (tx) => {
    if (!(await ownsAccount(tx, phone))) {
      return known ? onDevice(tx, person, known) : onNewDevice(tx, person, meta);
    }
    const isActivating = and(
      eq(merchantActivations.phone, phone),
      isNull(merchantActivations.decidedAt),
    );
    // دخل والرموز مطفأة، ثم شُغّلت: يربط تطبيقه من جهازه المعروف بلا حضور
    const isJustLinking = known !== null && (await isOwnerAlready(tx, person));
    if (!isJustLinking && (await tx.$count(merchantActivations, isActivating)) === 0) {
      throw new AppError(409, "activation_needed", "احضر إلى فرعك ومعك هويتك لتفعيل حسابك");
    }
    if (code === undefined) return stepOf(codes, { setup: await codes.startSetup(tx, person) });
    await codes.finishSetup(tx, person, code);
    await tx.update(merchantActivations).set({ setUpAt: new Date() }).where(isActivating);
    await claimAccounts(tx, person, meta);
    return onNewDevice(tx, person, meta);
  });
}

/** بعد أن يبدّل كلمته المؤقتة يربط تطبيقه */
export const linksApp = (db: Db, codes: PhoneCodes, phone: string): Promise<boolean> =>
  codes.from === "app" ? db.asSystem((tx) => ownsAccount(tx, phone)) : Promise.resolve(false);
