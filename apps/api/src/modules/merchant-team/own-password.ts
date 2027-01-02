/** يبدّل كلمة سره وهو داخل. يخرج من كل أجهزته الأخرى: قد يكون سببها من عرفها */
import type { changePasswordBody } from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "../../db/client.ts";
import { merchantPeople } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { hashPassword, verifyPassword } from "../../lib/crypto.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import { clearAttempts, MAX_FAILURES, reserveAttempt, tooMany } from "../auth/throttle.ts";
import { forgetDevices, type MemberAuth } from "./member-sessions.ts";
import { logOf } from "./person-log.ts";
import { onNewDevice, type SignedIn } from "./sign-in.ts";

export async function changeOwnPassword(
  db: Db,
  { personId, phone }: MemberAuth,
  { currentPassword, newPassword }: z.output<typeof changePasswordBody>,
  meta: RequestMeta,
): Promise<SignedIn> {
  const key = `login:own:${personId}`;
  const isHim = eq(merchantPeople.id, personId);
  const { given, failures } = await db.asSystem(async (tx) => ({
    given: (await tx.select().from(merchantPeople).where(isHim))[0]?.passwordHash ?? null,
    failures: await reserveAttempt(tx, key),
  }));
  if (failures > MAX_FAILURES) throw tooMany();
  if (!(await verifyPassword(given, currentPassword)) || given === null) {
    throw invalidField("currentPassword", "كلمة السر الحالية غير صحيحة");
  }
  if (newPassword === currentPassword) throw invalidField("newPassword", "اختر كلمة غير الحالية");
  const passwordHash = await hashPassword(newPassword);
  return db.asSystem(async (tx) => {
    await clearAttempts(tx, key);
    const changed = await tx
      .update(merchantPeople)
      .set({ passwordHash })
      .where(and(isHim, eq(merchantPeople.passwordHash, given)))
      .returning({ id: merchantPeople.id });
    if (changed.length === 0) throw new AppError(409, "changed_since", "تبدلت كلمة سرك قبل لحظة");
    await forgetDevices(tx, personId);
    await logOf(tx, personId, "team.password_set", meta);
    return onNewDevice(tx, { id: personId, phone }, meta);
  });
}
