/**
 * صاحب الحساب ينقله إلى رقم آخر: رمز على رقمه الآن، ورمز على الجديد.
 * بعدها يخرج من كل أجهزته، ويتوقف خروج المال يوماً لينتبه إذا لم يكن هو.
 */
import type { newOwnerPhoneBody } from "@dahab/shared";
import { eq } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { merchantMembers, merchantPeople, merchants } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { lockMerchantMoney } from "../payouts/dues.ts";
import { heldFromNow } from "../payouts/payout-destination.ts";
import { endMemberSessions } from "./member-sessions.ts";
import { askOnClash, assertPhoneFree } from "./phone-clash.ts";
import type { PhoneCodes } from "./phone-codes.ts";

export class OwnerPhone {
  readonly #db: Db;
  readonly #codes: PhoneCodes;

  constructor(db: Db, codes: PhoneCodes) {
    this.#db = db;
    this.#codes = codes;
  }

  /** الرمز على الرقم الجديد. في رسالته اسم الحساب، فلا يصلح لحساب آخر */
  async askNew(member: Member, phone: string, meta: RequestMeta): Promise<void> {
    if (phone === member.phone) throw invalidField("phone", "هذا رقمك الآن");
    await this.#codes.reserve(phone, "new_phone", meta.ip);
    await this.#codes.send(phone, "new_phone", member.merchantName);
  }

  async change(
    member: Member,
    { phone, newCode, code }: z.output<typeof newOwnerPhoneBody>,
    meta: RequestMeta,
  ): Promise<void> {
    if (phone === member.phone) throw invalidField("phone", "هذا رقمك الآن");
    await this.#assertBoth(member, phone, newCode, code);
    const { merchantId, merchantName: about } = member;
    await askOnClash(this.#db, () =>
      this.#db.asMember(member, async (tx) => {
        await lockMerchantMoney(tx, merchantId);
        await assertPhoneFree(tx, "merchant", {
          ...{ phone, fullName: member.fullName, askedByName: member.fullName },
          ...{ merchantId, branchId: member.branchId },
        });
        await this.#codes.spend(tx, member.phone, "owner_action", code);
        await this.#codes.spend(tx, phone, "new_phone", newCode, about);
        await elevated(tx, () => move(tx, member, phone));
        await writeAudit(tx, meta, {
          ...{ actor: null, member, merchantId, branchId: member.branchId },
          action: "team.owner_phone_changed",
          entity: { id: member.id, label: member.fullName },
          before: { phone: member.phone },
          after: { phone },
        });
      }),
    );
  }

  async #assertBoth(member: Member, phone: string, newCode: string, code: string) {
    try {
      await this.#codes.assertRight(phone, "new_phone", newCode, member.merchantName);
    } catch (error) {
      throw isWrongCode(error) ? invalidField("newCode", error.message) : error;
    }
    await this.#codes.assertRight(member.phone, "owner_action", code);
  }
}

const isWrongCode = (error: unknown): error is AppError =>
  error instanceof AppError && error.fields?.code !== undefined;

/** من له كلمة سر على الرقم الجديد يدخل بها، وغيره بكلمته نفسها. الجهاز يحتاج رمزاً من جديد */
async function move(tx: Tx, member: Member, phone: string): Promise<void> {
  const { passwordHash } = onlyRow(
    await tx
      .select({ passwordHash: merchantPeople.passwordHash })
      .from(merchantPeople)
      .where(eq(merchantPeople.phone, member.phone)),
  );
  await tx.insert(merchantPeople).values({ phone, passwordHash }).onConflictDoNothing();
  const { id: personId } = onlyRow(
    await tx
      .select({ id: merchantPeople.id })
      .from(merchantPeople)
      .where(eq(merchantPeople.phone, phone)),
  );
  await tx
    .update(merchantMembers)
    .set({ phone, personId })
    .where(eq(merchantMembers.id, member.id));
  await tx
    .update(merchants)
    .set({ phone, payoutsHeldUntil: heldFromNow() })
    .where(eq(merchants.id, member.merchantId));
  await endMemberSessions(tx, member.id);
}
