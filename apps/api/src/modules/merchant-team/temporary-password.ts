/** كلمة مؤقتة يعرفها من أعطاها: تعمل يوماً، ولا يدخل بها صاحبها قبل أن يختار غيرها */
import { and, eq, isNull, ne } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { merchantMembers, merchantPeople } from "../../db/schema/index.ts";
import { AppError } from "../../lib/errors.ts";
import { clearAttempts, loginKeys } from "../auth/throttle.ts";
import { forgetDevices } from "./member-sessions.ts";

const LIFE_HOURS = 24;
const LOCKED_OUT = new Date(0);
/** سره القديم وأجهزته تسقط معها */
const FRESH = { totpSecret: null, totpLastStep: null, totpConfirmedAt: null };

export async function giveTemporary(tx: Tx, phone: string, passwordHash: string): Promise<void> {
  const values = {
    ...{ passwordHash, ...FRESH },
    temporaryUntil: new Date(Date.now() + LIFE_HOURS * 3_600_000),
  };
  const { id } = onlyRow(
    await tx
      .insert(merchantPeople)
      .values({ phone, ...values })
      .onConflictDoUpdate({ target: merchantPeople.phone, set: values })
      .returning({ id: merchantPeople.id }),
  );
  await forgetDevices(tx, id);
  await clearAttempts(tx, loginKeys(`merchant:${phone}`, "").phone);
}

/** لا نسأله كلمة جديدة ثم نرفضها */
export function assertTemporaryWorks(until: Date): void {
  if (until > new Date()) return;
  throw until.getTime() === LOCKED_OUT.getTime()
    ? new AppError(403, "not_activated", "لم نستطع تأكيد حسابك. احضر إلى فرعك ومعك هويتك")
    : new AppError(403, "temporary_ended", "انتهى وقت الكلمة المؤقتة. اطلب غيرها");
}

/** لا يدخل أحد بهذا الرقم حتى يُعطى كلمة جديدة */
export async function lockOut(tx: Tx, phone: string): Promise<void> {
  const [person] = await tx
    .update(merchantPeople)
    .set({ ...FRESH, temporaryUntil: LOCKED_OUT })
    .where(eq(merchantPeople.phone, phone))
    .returning({ id: merchantPeople.id });
  if (person) await forgetDevices(tx, person.id);
}

/** لمن لا حساب له في التطبيق بعد. غيره كلمته له */
export const giveFirst = (tx: Tx, phone: string, passwordHash: string): Promise<boolean> =>
  elevated(tx, async () => {
    if ((await tx.$count(merchantPeople, eq(merchantPeople.phone, phone))) > 0) return false;
    await giveTemporary(tx, phone, passwordHash);
    return true;
  });

/** من يعطيه كلمة يستطيع أن يدخل بها، فلا يفتح بها عمله عند تاجر آخر */
export const assertOnlyHere = (tx: Tx, merchantId: number, phone: string): Promise<void> =>
  elevated(tx, async () => {
    const isElsewhere = and(
      eq(merchantMembers.phone, phone),
      ne(merchantMembers.merchantId, merchantId),
      isNull(merchantMembers.stoppedAt),
    );
    if ((await tx.$count(merchantMembers, isElsewhere)) > 0) {
      throw new AppError(
        409,
        "works_elsewhere",
        "يعمل عند تاجر آخر أيضاً. يوقفه أحدكما، ثم يعطيه الآخر كلمة جديدة",
      );
    }
  });
