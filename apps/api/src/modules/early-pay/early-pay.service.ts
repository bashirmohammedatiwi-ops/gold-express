/** «عند التسليم» من الطلب إلى الرجوع. من أعدّ الطلب لا يوافق عليه، والسقف قرار الإدارة العامة */
import {
  type AuditAction,
  can,
  EARLY_PAY_VERDICT_LABELS,
  type EarlyPay,
  type EarlyPayAction,
  type EarlyPayLimit,
  type earlyPayApproveBody,
  type earlyPayListQuery,
  type earlyPayRequestBody,
  type MerchantEarlyPay,
  nextWorkDay,
} from "@dahab/shared";
import { and, desc, eq, inArray, isNotNull, lt, ne, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { earlyPayLimits, earlyPays, merchants } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { inBranches } from "../../lib/scope.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { lockMerchantMoney } from "../payouts/dues.ts";
import { IS_RUNNING } from "../payouts/early-dues.ts";
import { actionsFor, type EarlyPayRow, earlyPaysWhere } from "./early-pay-view.ts";
import { suggestionFor } from "./suggestion.ts";

const NOT_NOW: Record<EarlyPayAction, string> = {
  approve: "توافق الإدارة العامة، ولا يوافق من أعدّ الطلب",
  reject: "لا يُرفض الآن",
  resume: "لم يوقفه النظام، أو القرار للإدارة العامة",
  end: "لا يعمل الآن، أو أُشعر التاجر بنهايته",
};
/** ما زال التاجر يملك سقفاً، ولو أوقفه النظام مؤقتاً */
const IS_GRANTED = and(
  eq(earlyPays.status, "active"),
  sql`(${earlyPays.endsAt} is null or ${earlyPays.endsAt} > now())`,
);
const VIEWS: Record<z.output<typeof earlyPayListQuery>["view"], SQL | undefined> = {
  requested: eq(earlyPays.status, "requested"),
  paused: and(IS_GRANTED, isNotNull(earlyPays.pausedAt)),
  active: IS_RUNNING,
};
type Merchant = typeof merchants.$inferSelect;

export class EarlyPayService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(actor: Actor, { view, cursor }: z.output<typeof earlyPayListQuery>, size = PAGE) {
    return this.#db.asActor(actor, async (tx) => {
      const before = cursor ? lt(earlyPays.id, cursor) : undefined;
      const rows = await earlyPaysWhere(tx, actor, and(VIEWS[view], before), size + 1);
      return pageOf(rows, ({ id }) => id, size);
    });
  }

  ofMerchant(actor: Actor, merchantId: number): Promise<MerchantEarlyPay> {
    return this.#db.asActor(actor, async (tx) => {
      const merchant = await merchantHere(tx, actor, merchantId);
      const mine = await earlyPaysWhere(
        tx,
        actor,
        and(
          eq(earlyPays.merchantId, merchantId),
          inArray(earlyPays.status, ["requested", "active"]),
        ),
      );
      const request = mine.find(({ status }) => status === "requested") ?? null;
      const current = mine.find(({ status }) => status === "active") ?? null;
      const isOpen = (await lastLimit(tx)) !== undefined;
      return {
        current,
        request,
        suggestion: await suggestionFor(tx, merchant),
        isOpen,
        canRequest: isOpen && !request && merchant.isActive && can(actor, "early_pay.request"),
      };
    });
  }

  request(
    actor: Actor,
    merchantId: number,
    { ceiling, note }: z.output<typeof earlyPayRequestBody>,
    meta: RequestMeta,
  ): Promise<EarlyPay> {
    return this.#db.asActor(actor, async (tx) => {
      const merchant = await merchantHere(tx, actor, merchantId);
      await lockMerchantMoney(tx, merchantId);
      if (!merchant.isActive) throw new AppError(409, "merchant_stopped", "حساب التاجر متوقف");
      if (!(await lastLimit(tx))) throw stillClosed();
      const waiting = and(eq(earlyPays.merchantId, merchantId), VIEWS.requested);
      const [open] = await tx.select({ id: earlyPays.id }).from(earlyPays).where(waiting);
      if (open) throw new AppError(409, "already_requested", "للتاجر طلب ينتظر الإدارة");
      const row = await elevated(tx, async () =>
        onlyRow(
          await tx
            .insert(earlyPays)
            .values({
              merchantId,
              ceiling,
              requestNote: note,
              requestedBy: actor.id,
              requestedByName: actor.fullName,
            })
            .returning(),
        ),
      );
      await log(tx, actor, meta, "early_pay.requested", row, merchant, { ceiling, note });
      return viewOne(tx, actor, row.id);
    });
  }

  /** يبدأ على ما يُسلَّم بعد الموافقة. وتغيير سقف يعمل لا يوقف ما بدأ */
  approve(
    actor: Actor,
    id: number,
    { ceiling, note }: z.output<typeof earlyPayApproveBody>,
    meta: RequestMeta,
  ): Promise<EarlyPay> {
    return this.#step(actor, id, "approve", async (tx, row, merchant) => {
      if (!merchant.isActive) throw new AppError(409, "merchant_stopped", "حساب التاجر متوقف");
      const { verdict } = await suggestionFor(tx, merchant);
      if (verdict !== "suitable" && !note) {
        throw invalidField("note", `النظام يقول: ${EARLY_PAY_VERDICT_LABELS[verdict]}. اكتب سببك`);
      }
      await assertCompanyLimit(tx, row.merchantId, ceiling);
      const now = new Date();
      await elevated(tx, async () => {
        const [current] = await tx
          .select()
          .from(earlyPays)
          .where(and(eq(earlyPays.merchantId, row.merchantId), eq(earlyPays.status, "active")));
        if (current) await save(tx, current.id, { status: "ended", endNote: `بدله الطلب ${id}` });
        const goesOn = current && (current.endsAt === null || current.endsAt > now);
        await save(tx, id, {
          status: "active",
          ceiling,
          ...decidedBy(actor, note),
          startsAt: goesOn ? current.startsAt : now,
          resumedAt: now,
        });
      });
      await log(tx, actor, meta, "early_pay.approved", row, merchant, { ceiling, note });
    });
  }

  reject(actor: Actor, id: number, note: string, meta: RequestMeta): Promise<EarlyPay> {
    return this.#step(actor, id, "reject", async (tx, row, merchant) => {
      const isMine = row.requestedBy === actor.id;
      await save(tx, id, {
        status: "rejected",
        ...(isMine ? { decidedAt: new Date(), decisionNote: note } : decidedBy(actor, note)),
      });
      await log(tx, actor, meta, "early_pay.rejected", row, merchant, { note });
    });
  }

  resume(actor: Actor, id: number, note: string, meta: RequestMeta): Promise<EarlyPay> {
    return this.#step(actor, id, "resume", async (tx, row, merchant) => {
      if (!merchant.isActive) throw new AppError(409, "merchant_stopped", "حساب التاجر متوقف");
      await save(tx, id, { pausedAt: null, pauseReason: null, resumedAt: new Date() });
      await log(tx, actor, meta, "early_pay.resumed", row, merchant, { note });
    });
  }

  /** يعلم التاجر قبله بأيام عمل. وما أوقفه النظام ينتهي الآن، لأنه لا يُدفع أصلاً */
  end(actor: Actor, id: number, note: string, meta: RequestMeta): Promise<EarlyPay> {
    return this.#step(actor, id, "end", async (tx, row, merchant) => {
      const { calendar, rules, today } = await workplaceOf(tx, merchant.branchId);
      let lastDay = today;
      for (let i = 0; i < rules.earlyPayNotice; i++) lastDay = nextWorkDay(lastDay, calendar);
      const endsAt =
        row.pausedAt || rules.earlyPayNotice === 0
          ? new Date()
          : new Date(`${lastDay}T23:59:59+03:00`);
      await save(tx, id, { endsAt, endNote: note });
      await log(tx, actor, meta, "early_pay.ended", row, merchant, {
        endsAt: endsAt.toISOString(),
        note,
      });
    });
  }

  limit(actor: Actor): Promise<EarlyPayLimit> {
    return this.#db.asActor(actor, viewLimit);
  }

  /** إنزاله لا يمس السقوف الممنوحة، ويمنع منح غيرها حتى تتسع */
  setLimit(actor: Actor, limit: number, meta: RequestMeta): Promise<EarlyPayLimit> {
    return this.#db.asActor(actor, async (tx) => {
      await lockLimit(tx);
      const before = await lastLimit(tx);
      if (before?.amount === limit) return viewLimit(tx);
      await elevated(tx, () =>
        tx
          .insert(earlyPayLimits)
          .values({ amount: limit, setBy: actor.id, setByName: actor.fullName }),
      );
      await writeAudit(tx, meta, {
        actor,
        action: "early_pay.limit_set",
        entity: { id: "company", label: "الشركة كلها" },
        before: { companyLimit: before?.amount ?? null },
        after: { companyLimit: limit },
      });
      return viewLimit(tx);
    });
  }

  /** مال التاجر مقفل قبل كل خطوة، فلا يعتمد كشف بسقف يتغير */
  #step(
    actor: Actor,
    id: number,
    action: EarlyPayAction,
    run: (tx: Tx, row: EarlyPayRow, merchant: Merchant) => Promise<void>,
  ): Promise<EarlyPay> {
    return this.#db.asActor(actor, async (tx) => {
      const [seen] = await tx.select().from(earlyPays).where(eq(earlyPays.id, id));
      if (!seen) throw notFound("الطلب");
      const merchant = await merchantHere(tx, actor, seen.merchantId);
      await lockMerchantMoney(tx, seen.merchantId);
      const row = onlyRow(await tx.select().from(earlyPays).where(eq(earlyPays.id, id)));
      if (!actionsFor(actor, row).includes(action)) throw forbidden(NOT_NOW[action]);
      await run(tx, row, merchant);
      return viewOne(tx, actor, id);
    });
  }
}

const stillClosed = () =>
  new AppError(409, "early_pay_closed", "تحدد الإدارة العامة سقف الشركة أولاً");

async function merchantHere(tx: Tx, actor: Actor, id: number): Promise<Merchant> {
  const [merchant] = await tx
    .select()
    .from(merchants)
    .where(and(eq(merchants.id, id), inBranches(actor, merchants.branchId)));
  if (!merchant) throw notFound("التاجر");
  return merchant;
}

const viewOne = async (tx: Tx, actor: Actor, id: number): Promise<EarlyPay> =>
  onlyRow(await earlyPaysWhere(tx, actor, eq(earlyPays.id, id)));

const decidedBy = (actor: Actor, note: string | null) => ({
  decidedBy: actor.id,
  decidedByName: actor.fullName,
  decidedAt: new Date(),
  decisionNote: note,
});

const lockLimit = (tx: Tx) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtext('early_pay_limit'))`);

const lastLimit = (tx: Tx) =>
  elevated(tx, async () => {
    const [last] = await tx.select().from(earlyPayLimits).orderBy(desc(earlyPayLimits.id)).limit(1);
    return last;
  });

const grantedTo = (tx: Tx, others?: SQL) =>
  elevated(tx, async () => {
    const { granted } = onlyRow(
      await tx
        .select({
          granted: sql<number>`coalesce(sum(${earlyPays.ceiling}), 0)`.mapWith(Number),
        })
        .from(earlyPays)
        .where(and(IS_GRANTED, others)),
    );
    return granted;
  });

async function viewLimit(tx: Tx): Promise<EarlyPayLimit> {
  const last = await lastLimit(tx);
  return {
    limit: last?.amount ?? null,
    granted: await grantedTo(tx),
    setByName: last?.setByName ?? null,
    setAt: last?.at.toISOString() ?? null,
  };
}

/** موافقتان معاً لا تتجاوزان سقف الشركة */
async function assertCompanyLimit(tx: Tx, merchantId: number, ceiling: number): Promise<void> {
  await lockLimit(tx);
  const limit = (await lastLimit(tx))?.amount;
  if (limit === undefined) throw stillClosed();
  const left = limit - (await grantedTo(tx, ne(earlyPays.merchantId, merchantId)));
  if (ceiling > left) {
    throw invalidField(
      "ceiling",
      `الباقي من سقف الشركة ${Math.max(0, left).toLocaleString("en")} د.ع`,
    );
  }
}

const save = (tx: Tx, id: number, values: Partial<typeof earlyPays.$inferInsert>) =>
  elevated(tx, () => tx.update(earlyPays).set(values).where(eq(earlyPays.id, id)));

const log = (
  tx: Tx,
  actor: Actor,
  meta: RequestMeta,
  action: AuditAction,
  row: EarlyPayRow,
  merchant: Merchant,
  after: Record<string, unknown>,
) =>
  writeAudit(tx, meta, {
    actor,
    action,
    entity: { id: row.id, label: merchant.name },
    branchId: merchant.branchId,
    after,
  });
