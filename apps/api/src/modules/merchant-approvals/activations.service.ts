/**
 * تفعيل حساب صاحب التاجر والرسائل مغلقة: يحضر إلى الفرع ويأخذ كلمة مؤقتة، ويختار غيرها ويربط تطبيق
 * المصادقة على هاتفه، ثم تتصل به الإدارة العامة. حتى توافق يكتب الشحنات وحدها، ولا يخرج ماله.
 */
import type { ActivationPage, ActivationStarted, CallDecision } from "@dahab/shared";
import { and, desc, eq, isNull, ne, or, sql } from "drizzle-orm";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { merchantActivations, merchantMembers, merchants } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { hashPassword, temporaryPassword } from "../../lib/crypto.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { inBranches } from "../../lib/scope.ts";
import { merchantAt } from "../merchant-team/our-side.ts";
import { ownerOf } from "../merchant-team/owner-account.ts";
import {
  closeActivations,
  contractOf,
  hold,
  moveOwner,
  release,
  undoActivation,
} from "../merchant-team/owner-hold.ts";
import { askOnClash, assertPhoneFree } from "../merchant-team/phone-clash.ts";
import { giveTemporary } from "../merchant-team/temporary-password.ts";
import { lockMerchantMoney } from "../payouts/dues.ts";
import { activationAt, logActivation, readActivations } from "./activation-view.ts";
import { assertOffice, countTry } from "./calls.ts";

const REPLACED = "بدأ تفعيل جديد";

export class Activations {
  readonly #db: Db;
  /** الرسائل مغلقة. وهي تعمل يفعّل التاجر حسابه وحده برمز على هاتفه */
  readonly #isNeeded: boolean;

  readonly #linksApp: boolean;

  constructor(db: Db, { isNeeded, linksApp }: { isNeeded: boolean; linksApp: boolean }) {
    this.#db = db;
    this.#isNeeded = isNeeded;
    this.#linksApp = linksApp;
  }

  page(actor: Actor, merchantId: number): Promise<ActivationPage> {
    return this.#db.asActor(actor, async (tx) => {
      await merchantAt(tx, actor, merchantId);
      const [latest] = await readActivations(tx, actor, {
        where: eq(merchantActivations.merchantId, merchantId),
        order: [desc(merchantActivations.id)],
        limit: 1,
      });
      return { isNeeded: this.#isNeeded, linksApp: this.#linksApp, latest: latest ?? null };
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
        const isHis = or(
          eq(merchantActivations.merchantId, merchantId),
          eq(merchantActivations.phone, phone),
        );
        await closeActivations(tx, isHis, REPLACED);
        const isNew = phone !== contractPhone;
        await assertOpensNothingElse(tx, actor, { merchantId, phone, isNew });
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
        if (approve) {
          await tx.update(merchants).set({ phone }).where(eq(merchants.id, merchantId));
          await release(tx, phone);
        } else {
          await undoActivation(tx, activation);
        }
      });
      const action = approve ? "activation.approved" : "activation.refused";
      await logActivation(tx, meta, actor, activation, action, { note });
    });
  }
}

/** الكلمة المؤقتة يراها موظفنا، وقد لا يحضر معه صاحب الرقم. فلا تفتح عملاً عند تاجر آخر */
async function assertOpensNothingElse(
  tx: Tx,
  actor: Actor,
  { merchantId, phone, isNew }: { merchantId: number; phone: string; isNew: boolean },
): Promise<void> {
  const others = await tx
    .select({
      job: merchantMembers.job,
      isNear: sql<boolean>`${inBranches(actor, merchants.branchId) ?? sql`true`}`,
    })
    .from(merchantMembers)
    .innerJoin(merchants, eq(merchants.id, merchantMembers.merchantId))
    .where(
      and(
        eq(merchantMembers.phone, phone),
        or(ne(merchantMembers.merchantId, merchantId), ne(merchantMembers.job, "owner")),
        isNew ? undefined : isNull(merchantMembers.stoppedAt),
      ),
    );
  if (others.some(({ job }) => isNew || job !== "owner")) {
    throw invalidField(
      "phone",
      "بهذا الرقم شخص عند تاجر آخر أو في فريق هذا التاجر. اكتب رقماً غيره",
    );
  }
  if (others.some(({ isNear }) => !isNear)) {
    throw forbidden("له حساب تاجر في فرع آخر، فتفعّله الإدارة العامة");
  }
}
