/**
 * تفعيل حساب صاحب التاجر والرسائل مغلقة: يحضر إلى الفرع ويأخذ كلمة مؤقتة، ويختار غيرها ويربط تطبيق
 * المصادقة على هاتفه، ثم تتصل به الإدارة العامة. حتى توافق يكتب الشحنات وحدها، ولا يخرج ماله.
 */
import type { ActivationPage, ActivationStarted, CallDecision } from "@dahab/shared";
import { and, desc, eq, inArray, ne, or } from "drizzle-orm";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { merchantActivations, merchantMembers, merchants } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { hashPassword, temporaryPassword } from "../../lib/crypto.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { endMemberSessions } from "../merchant-team/member-sessions.ts";
import { merchantAt } from "../merchant-team/our-side.ts";
import { ownerOf } from "../merchant-team/owner-account.ts";
import { askOnClash, assertPhoneFree } from "../merchant-team/phone-clash.ts";
import { giveTemporary, lockOut } from "../merchant-team/temporary-password.ts";
import { lockMerchantMoney } from "../payouts/dues.ts";
import {
  activationAt,
  IS_OPEN_ACTIVATION,
  logActivation,
  readActivations,
} from "./activation-view.ts";
import { assertOffice, countTry } from "./calls.ts";

const REPLACED = "بدأ تفعيل جديد";

export class Activations {
  readonly #db: Db;
  /** الرسائل مغلقة. وهي تعمل يفعّل التاجر حسابه وحده برمز على هاتفه */
  readonly #isNeeded: boolean;

  constructor(db: Db, isNeeded: boolean) {
    this.#db = db;
    this.#isNeeded = isNeeded;
  }

  page(actor: Actor, merchantId: number): Promise<ActivationPage> {
    return this.#db.asActor(actor, async (tx) => {
      await merchantAt(tx, actor, merchantId);
      const [latest] = await readActivations(tx, actor, {
        where: eq(merchantActivations.merchantId, merchantId),
        order: [desc(merchantActivations.id)],
        limit: 1,
      });
      return { isNeeded: this.#isNeeded, latest: latest ?? null };
    });
  }

  async start(
    actor: Actor,
    merchantId: number,
    wanted: string | null,
    meta: RequestMeta,
  ): Promise<ActivationStarted> {
    if (!this.#isNeeded) {
      throw new AppError(409, "messages_on", "يفعّل التاجر حسابه من التطبيق برمز يصل هاتفه");
    }
    const password = temporaryPassword();
    const passwordHash = await hashPassword(password);
    const run = async (tx: Tx) => {
      const { branchId } = await merchantAt(tx, actor, merchantId);
      await lockMerchantMoney(tx, merchantId);
      const { contractPhone, isActive } = await contractOf(tx, merchantId);
      if (!isActive) throw new AppError(409, "merchant_stopped", "هذا التاجر متوقف");
      const phone = wanted ?? contractPhone;
      const owner = await ownerOf(tx, merchantId);
      if (phone !== contractPhone) {
        await assertPhoneFree(tx, "merchant", {
          ...{ phone, merchantId, branchId, fullName: owner.name, askedByName: actor.fullName },
        });
      }
      const { id } = await elevated(tx, async () => {
        await closeOpen(tx, merchantId, phone);
        if (phone !== contractPhone) await assertNobodyWorksAt(tx, phone);
        await moveOwner(tx, merchantId, phone);
        await giveTemporary(tx, phone, passwordHash);
        await hold(tx, phone);
        return onlyRow(
          await tx
            .insert(merchantActivations)
            .values({
              ...{ merchantId, phone, contractPhone },
              ...{ startedBy: actor.id, startedByName: actor.fullName },
            })
            .returning({ id: merchantActivations.id }),
        );
      });
      const activation = await activationAt(tx, actor, id);
      await logActivation(tx, meta, actor, activation, "activation.started");
      return { activation, temporaryPassword: password };
    };
    return askOnClash(this.#db, () => this.#db.asActor(actor, run));
  }

  /** موظف في الإدارة العامة غير من بدأه، بعد أن يتصل بالرقم المسجل في العقد */
  decide(actor: Actor, id: number, decision: CallDecision, meta: RequestMeta): Promise<void> {
    assertOffice(actor);
    return this.#db.asActor(actor, async (tx) => {
      const { merchantId } = await activationAt(tx, actor, id);
      await lockMerchantMoney(tx, merchantId);
      const activation = await activationAt(tx, actor, id);
      const { state, isMine, phone } = activation;
      if (state === "approved" || state === "refused") throw notFound("التفعيل");
      if (isMine) throw forbidden("بدأته أنت أو أرفقت ورقته، فيوافق عليه غيرك");
      if (decision.answer === "no_answer") {
        await countTry(tx, merchantActivations, id);
        return;
      }
      const { note } = decision;
      const approve = decision.answer === "confirmed";
      if (approve && state !== "sent") {
        throw new AppError(409, "no_paper", "لم تصل الورقة التي وقّعها التاجر");
      }
      await elevated(tx, async () => {
        await tx
          .update(merchantActivations)
          .set({
            ...{ isApproved: approve, note, decidedAt: new Date() },
            ...{ decidedBy: actor.id, decidedByName: actor.fullName },
          })
          .where(eq(merchantActivations.id, id));
        if (approve) await release(tx, merchantId, phone);
        else await undo(tx, activation);
      });
      const action = approve ? "activation.approved" : "activation.refused";
      await logActivation(tx, meta, actor, activation, action, { note });
    });
  }
}

const contractOf = async (tx: Tx, merchantId: number) =>
  onlyRow(
    await tx
      .select({ contractPhone: merchants.phone, isActive: merchants.isActive })
      .from(merchants)
      .where(eq(merchants.id, merchantId)),
  );

const ownedBy = (tx: Tx, phone: string) =>
  tx
    .select({ id: merchantMembers.merchantId })
    .from(merchantMembers)
    .where(and(eq(merchantMembers.phone, phone), eq(merchantMembers.job, "owner")));

/** كل حساب يملكه هذا الرقم يقف معه: كلمته الجديدة تفتحها كلها */
const hold = (tx: Tx, phone: string) =>
  tx
    .update(merchants)
    .set({ ownerHeldAt: new Date() })
    .where(inArray(merchants.id, ownedBy(tx, phone)));

/** حسابه الآخر يُفتح إذا كان مسجلاً في عقده بهذا الرقم أيضاً */
async function release(tx: Tx, merchantId: number, phone: string): Promise<void> {
  await tx.update(merchants).set({ phone }).where(eq(merchants.id, merchantId));
  await tx
    .update(merchants)
    .set({ ownerHeldAt: null })
    .where(and(eq(merchants.phone, phone), inArray(merchants.id, ownedBy(tx, phone))));
}

/** يرجع إلى رقم عقده، ومن دخل بالكلمة المؤقتة يخرج. ويبقى موقوفاً حتى تفعيل جديد */
async function undo(tx: Tx, { merchantId, phone }: { merchantId: number; phone: string }) {
  const { contractPhone } = await contractOf(tx, merchantId);
  await moveOwner(tx, merchantId, contractPhone);
  await lockOut(tx, phone);
}

/** تفعيل بدأ لهذا التاجر أو بهذا الرقم ولم يُقرَّر */
async function closeOpen(tx: Tx, merchantId: number, phone: string): Promise<void> {
  const closed = await tx
    .update(merchantActivations)
    .set({ isApproved: false, note: REPLACED, decidedAt: new Date() })
    .where(
      and(
        IS_OPEN_ACTIVATION,
        or(eq(merchantActivations.merchantId, merchantId), eq(merchantActivations.phone, phone)),
      ),
    )
    .returning();
  for (const one of closed) await undo(tx, one);
}

/** الكلمة المؤقتة يراها موظفنا، فلا تُعطى لرقم يعمل به شخص عند تاجر آخر */
async function assertNobodyWorksAt(tx: Tx, phone: string): Promise<void> {
  const [used] = await tx
    .select({ id: merchantMembers.id })
    .from(merchantMembers)
    .where(eq(merchantMembers.phone, phone))
    .limit(1);
  if (used) throw invalidField("phone", "بهذا الرقم شخص عند تاجر آخر أو في فريق هذا التاجر");
}

async function moveOwner(tx: Tx, merchantId: number, phone: string): Promise<void> {
  const moved = await tx
    .update(merchantMembers)
    .set({ phone, personId: null, joinedAt: null })
    .where(
      and(
        eq(merchantMembers.merchantId, merchantId),
        eq(merchantMembers.job, "owner"),
        ne(merchantMembers.phone, phone),
      ),
    )
    .returning({ id: merchantMembers.id });
  for (const { id } of moved) await endMemberSessions(tx, id);
}
