/** المصروفات من الطلب إلى الدفع. ثلاثة أشخاص على الأقل يرونها: من أعدّها، ومن وافق، والدفتر */
import {
  type AuditAction,
  boxLine,
  can,
  type Expense,
  type ExpenseAction,
  type ExpenseSums,
  type expenseBody,
  type expenseListQuery,
  type expenseSumsQuery,
} from "@dahab/shared";
import { and, desc, eq, gte, inArray, isNull, lt, lte, ne, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { expenses } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { forbidden, notFound } from "../../lib/errors.ts";
import { boxOf, boxTooSmall, lockBox, postEntry } from "../../lib/ledger.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { branchIdsOfRegion, branchNameOf, inBranches } from "../../lib/scope.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { sumFields } from "../dashboard/figures.ts";
import { branchName } from "../organization/branches.service.ts";
import { onDays } from "../shipments/shipment-filters.ts";

type ExpenseRow = typeof expenses.$inferSelect;

/** نطاق من يسأل، ثم ما اختاره من مكان وأيام */
const placedOn = (
  actor: Actor,
  query: Pick<
    z.output<typeof expenseListQuery>,
    "branchId" | "regionId" | "office" | "from" | "to" | "by"
  >,
): (SQL | undefined)[] => {
  const { branchId, regionId, office, from, to, by } = query;
  return [
    inBranches(actor, expenses.branchId),
    branchId ? eq(expenses.branchId, branchId) : undefined,
    regionId ? inArray(expenses.branchId, branchIdsOfRegion(regionId)) : undefined,
    office ? isNull(expenses.branchId) : undefined,
    ...(by === "spent"
      ? [from ? gte(expenses.spentOn, from) : undefined, to ? lte(expenses.spentOn, to) : undefined]
      : onDays(by === "paid" ? expenses.paidAt : expenses.createdAt, from, to)),
  ];
};

const NOT_NOW: Record<ExpenseAction, string> = {
  approve: "لا يوافق من أعدّه، وفوق حد المدير توافق جهة أعلى من الفرع",
  reject: "لا يُرفض الآن",
  pay: "يدفعه موظف النقد بعد الموافقة، وغير من وافق",
  cancel: "لا يُلغى الآن",
};

function actionsFor(actor: Actor, row: ExpenseRow, isAboveLimit: boolean): ExpenseAction[] {
  const isMine = actor.id === row.preparedBy;
  const approves = can(actor, "cash.approve");
  const allowed: Partial<Record<ExpenseRow["status"], [ExpenseAction, boolean][]>> = {
    requested: [
      ["approve", approves && !isMine && (!isAboveLimit || actor.scope !== "branch")],
      ["reject", approves && !isMine],
      ["cancel", isMine],
    ],
    approved: [
      ["pay", can(actor, "cash.receive") && actor.id !== row.decidedBy],
      ["cancel", isMine || approves],
    ],
  };
  return (allowed[row.status] ?? []).filter(([, isAllowed]) => isAllowed).map(([action]) => action);
}

export class ExpensesService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(actor: Actor, query: z.output<typeof expenseListQuery>, size = PAGE) {
    return this.#db.asActor(actor, async (tx) => {
      const found = await tx
        .select({ row: expenses, branchName: branchNameOf(expenses.branchId) })
        .from(expenses)
        .where(
          and(
            ...placedOn(actor, query),
            query.id ? eq(expenses.id, query.id) : undefined,
            query.status ? eq(expenses.status, query.status) : undefined,
            query.category ? eq(expenses.category, query.category) : undefined,
            query.cursor ? lt(expenses.id, query.cursor) : undefined,
          ),
        )
        .orderBy(desc(expenses.id))
        .limit(size + 1);
      const page = pageOf(found, ({ row }) => row.id, size);
      const limits = new Map<number | null, number>();
      for (const id of new Set(page.items.map(({ row }) => row.branchId))) {
        limits.set(id, await limitOf(tx, id));
      }
      return {
        ...page,
        items: page.items.map((item) => toExpense(actor, item, limits.get(item.row.branchId) ?? 0)),
      };
    });
  }

  /** ما صُرف في أيام، بنداً بنداً. المرفوض والملغى ليسا مصروفاً */
  sums(actor: Actor, query: z.output<typeof expenseSumsQuery>): Promise<ExpenseSums> {
    return this.#db.asActor(actor, async (tx) => {
      const sumWhen = (when: SQL) =>
        sql<number>`coalesce(sum(${expenses.amount}) filter (where ${when}), 0)`.mapWith(Number);
      const isPaid = eq(expenses.status, "paid");
      const items = await tx
        .select({
          category: expenses.category,
          paid: sumWhen(isPaid),
          count: sql<number>`(count(*) filter (where ${isPaid}))::int`,
          waiting: sumWhen(ne(expenses.status, "paid")),
        })
        .from(expenses)
        .where(
          and(
            ...placedOn(actor, query),
            inArray(expenses.status, ["requested", "approved", "paid"]),
          ),
        )
        .groupBy(expenses.category);
      items.sort((a, b) => b.paid - a.paid || b.waiting - a.waiting);
      return { items, total: sumFields(items, ["paid", "count", "waiting"]) };
    });
  }

  create(actor: Actor, input: z.output<typeof expenseBody>, meta: RequestMeta): Promise<Expense> {
    return this.#db.asActor(actor, async (tx) => {
      const branchId = actor.branchId ?? input.branchId;
      if (branchId === null && actor.scope !== "company") throw forbidden("اختر الفرع");
      if (branchId !== null) await branchName(tx, branchId);
      const again = await sentBefore(tx, actor, { ...input, branchId });
      if (again !== null) return view(tx, actor, again);
      const row = await elevated(tx, async () =>
        onlyRow(
          await tx
            .insert(expenses)
            .values({
              ...input,
              branchId,
              preparedBy: actor.id,
              preparedByName: actor.fullName,
            })
            .returning(),
        ),
      );
      await log(tx, actor, meta, "expense.requested", row, {
        amount: row.amount,
        category: row.category,
        spentOn: row.spentOn,
      });
      return view(tx, actor, row.id);
    });
  }

  approve(actor: Actor, id: number, meta: RequestMeta): Promise<Expense> {
    return this.#step(actor, id, "approve", async (tx, row) => {
      await save(tx, id, { status: "approved", ...decidedBy(actor) });
      await log(tx, actor, meta, "expense.approved", row, { amount: row.amount });
    });
  }

  reject(actor: Actor, id: number, note: string, meta: RequestMeta): Promise<Expense> {
    return this.#step(actor, id, "reject", async (tx, row) => {
      await save(tx, id, { status: "rejected", note, ...decidedBy(actor) });
      await log(tx, actor, meta, "expense.rejected", row, { note });
    });
  }

  cancel(actor: Actor, id: number, note: string, meta: RequestMeta): Promise<Expense> {
    return this.#step(actor, id, "cancel", async (tx, row) => {
      await save(tx, id, { status: "cancelled", note });
      await log(tx, actor, meta, "expense.cancelled", row, { note });
    });
  }

  /** يخرج من صندوق من يدفعه، ويُحسب على الفرع الذي صُرف له */
  pay(actor: Actor, id: number, meta: RequestMeta): Promise<Expense> {
    return this.#step(actor, id, "pay", async (tx, row) => {
      const box = boxOf(actor);
      if ((await lockBox(tx, box)) < row.amount) throw boxTooSmall();
      const now = new Date();
      await postEntry(tx, {
        kind: "expense",
        at: now,
        branchId: row.branchId,
        actor,
        documentId: id,
        note: row.description,
        lines: [
          { account: "operating_expense", branchId: row.branchId, change: row.amount },
          boxLine(box, -row.amount),
        ],
      });
      await save(tx, id, {
        status: "paid",
        paidAt: now,
        paidBy: actor.id,
        paidByName: actor.fullName,
      });
      await log(tx, actor, meta, "expense.paid", row, { amount: row.amount });
    });
  }

  #step(
    actor: Actor,
    id: number,
    action: ExpenseAction,
    run: (tx: Tx, row: ExpenseRow) => Promise<void>,
  ): Promise<Expense> {
    return this.#db.asActor(actor, async (tx) => {
      const here = and(eq(expenses.id, id), inBranches(actor, expenses.branchId));
      const [seen] = await tx.select({ id: expenses.id }).from(expenses).where(here);
      if (!seen) throw notFound("المصروف");
      const row = await elevated(tx, async () =>
        onlyRow(await tx.select().from(expenses).where(eq(expenses.id, id)).for("update")),
      );
      const isAboveLimit = row.amount > (await limitOf(tx, row.branchId));
      if (!actionsFor(actor, row, isAboveLimit).includes(action)) throw forbidden(NOT_NOW[action]);
      await run(tx, row);
      return view(tx, actor, id);
    });
  }
}

/**
 * تأخر الجواب فأعاد الإرسال: ما كتبه بنفسه قبل دقيقة بكل حقوله، وما زال ينتظر، هو المصروف نفسه.
 * لو كُتب مرتين لوافق مديره على الاثنين ودُفع مرتين.
 */
async function sentBefore(
  tx: Tx,
  actor: Actor,
  { branchId, category, amount, description, receipt, spentOn }: z.output<typeof expenseBody>,
): Promise<number | null> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext('expense_by'), hashtext(${actor.id}))`,
  );
  const [same] = await tx
    .select({ id: expenses.id })
    .from(expenses)
    .where(
      and(
        eq(expenses.preparedBy, actor.id),
        eq(expenses.status, "requested"),
        sql`${expenses.createdAt} > now() - interval '1 minute'`,
        sql`${expenses.branchId} is not distinct from ${branchId}`,
        sql`${expenses.receipt} is not distinct from ${receipt}`,
        eq(expenses.category, category),
        eq(expenses.amount, amount),
        eq(expenses.description, description),
        eq(expenses.spentOn, spentOn),
      ),
    );
  return same?.id ?? null;
}

const limitOf = async (tx: Tx, branchId: number | null) =>
  (await workplaceOf(tx, branchId)).rules.expenseLimit;

const decidedBy = (actor: Actor) => ({
  decidedBy: actor.id,
  decidedByName: actor.fullName,
  decidedAt: new Date(),
});

async function view(tx: Tx, actor: Actor, id: number): Promise<Expense> {
  const found = onlyRow(
    await tx
      .select({ row: expenses, branchName: branchNameOf(expenses.branchId) })
      .from(expenses)
      .where(eq(expenses.id, id)),
  );
  return toExpense(actor, found, await limitOf(tx, found.row.branchId));
}

function toExpense(
  actor: Actor,
  { row, branchName: name }: { row: ExpenseRow; branchName: string | null },
  limit: number,
): Expense {
  const isAboveLimit = row.amount > limit;
  return {
    id: row.id,
    branchId: row.branchId,
    branchName: name,
    category: row.category,
    amount: row.amount,
    description: row.description,
    receipt: row.receipt,
    status: row.status,
    spentOn: row.spentOn,
    preparedByName: row.preparedByName,
    createdAt: row.createdAt.toISOString(),
    decidedByName: row.decidedByName,
    paidByName: row.paidByName,
    paidAt: row.paidAt?.toISOString() ?? null,
    note: row.note,
    isAboveLimit,
    actions: actionsFor(actor, row, isAboveLimit),
  };
}

const save = (tx: Tx, id: number, values: Partial<typeof expenses.$inferInsert>) =>
  elevated(tx, () => tx.update(expenses).set(values).where(eq(expenses.id, id)));

const log = (
  tx: Tx,
  actor: Actor,
  meta: RequestMeta,
  action: AuditAction,
  row: ExpenseRow,
  after: Record<string, unknown>,
) =>
  writeAudit(tx, meta, {
    actor,
    action,
    entity: { id: row.id, label: row.description.slice(0, 80) },
    branchId: row.branchId,
    after,
  });
