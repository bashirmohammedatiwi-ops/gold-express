/**
 * كشف صندوق موظف: ما كان فيه، وكل ما دخل وخرج، وما بقي. من أسطر الدفتر على حسابه نفسها.
 * من يراجع المال يرى كل صندوق في نطاقه. وصاحب الصندوق يرى صندوقه حتى آخر جرد له،
 * فلا يعرف كم يجب أن يكون فيه قبل أن يعدّه.
 */
import {
  type BoxListItem,
  type BoxStatement,
  type boxListQuery,
  type boxStatementQuery,
  can,
} from "@dahab/shared";
import { aliasedTable, and, asc, desc, eq, isNull, lte, or, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import {
  accounts,
  cashTransfers,
  ledgerDays,
  ledgerEntries,
  ledgerLines,
  merchants,
  shipments,
  users,
} from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { worksInBranch } from "../../lib/covers.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import { receivesCash } from "../../lib/hidden-cash.ts";
import { PAGE } from "../../lib/page.ts";
import { DIFFERENCE_PAPER, paperOf } from "../../lib/papers.ts";
import { branchNameOf, inBranches } from "../../lib/scope.ts";
import { onDays } from "../shipments/shipment-filters.ts";
import { lastCheckOf } from "./own-box.ts";

/** ما يراه من الصناديق: كلها في نطاقه لمن يراجع المال، وصندوقه وحده لصاحبه */
const seenBy = (actor: Actor): SQL | undefined =>
  and(
    eq(accounts.kind, "cash_box"),
    can(actor, "money.read")
      ? actor.scope === "company"
        ? undefined
        : or(inBranches(actor, accounts.branchId), eq(accounts.userId, actor.id))
      : eq(accounts.userId, actor.id),
  );

/** صاحبه يعمل الآن في فرعه نفسه، ولو بتغطية */
const IS_ACTIVE = sql<boolean>`(${users.isActive}
  and (${users.branchId} is not distinct from ${accounts.branchId}
    or ${worksInBranch(accounts.branchId, "cash.receive")}))`;

const selectBoxes = (tx: Tx, where: SQL | undefined) =>
  tx
    .select({
      id: accounts.id,
      ownerId: users.id,
      ownerName: users.fullName,
      branchId: accounts.branchId,
      branchName: branchNameOf(accounts.branchId),
      balance: accounts.balance,
      isActive: IS_ACTIVE,
    })
    .from(accounts)
    .innerJoin(users, eq(users.id, accounts.userId))
    .where(where);
type BoxRow = Awaited<ReturnType<typeof selectBoxes>>[number];

export const boxesOf = (
  db: Db,
  actor: Actor,
  { branchId, office }: z.output<typeof boxListQuery> = {},
): Promise<BoxListItem[]> =>
  // الحسابات تُقرأ بصلاحية الدفتر، فمن يرى ماذا شرط مكتوب هنا
  db.asActor(actor, (tx) =>
    elevated(tx, () =>
      selectBoxes(
        tx,
        and(
          seenBy(actor),
          branchId ? eq(accounts.branchId, branchId) : undefined,
          office ? isNull(accounts.branchId) : undefined,
        ),
      )
        // من يعمل الآن أولاً
        .orderBy(desc(IS_ACTIVE), asc(users.fullName)),
    ),
  );

export const boxStatement = (
  db: Db,
  actor: Actor,
  id: number,
  query: z.output<typeof boxStatementQuery>,
  size = PAGE,
): Promise<BoxStatement> =>
  db.asActor(actor, (tx) =>
    elevated(tx, async () => {
      const [box] = await selectBoxes(tx, and(seenBy(actor), eq(accounts.id, id)));
      if (!box) throw notFound("الصندوق");
      const isOwn = box.ownerId === actor.id;
      if (!isOwn) await assertNotComing(tx, actor, box.ownerId);
      const check = isOwn ? await lastCheckOf(tx, box) : undefined;
      const opening = check
        ? check.counted - (await movedFrom(tx, box.id, query.from, check.lastEntryId))
        : isOwn
          ? 0
          : await balanceBefore(tx, box, query.from);
      // لم يُجرد صندوقه بعد، فلا شيء يُعرض
      const limit = check?.lastEntryId ?? (isOwn ? 0 : null);
      const { items, count, ...sums } = await linesOf(tx, box.id, query, limit, opening, size);
      return {
        ownerName: box.ownerName,
        branchName: box.branchName,
        opening,
        byKind: sums.byKind,
        in: sums.in,
        out: sums.out,
        closing: opening + sums.in - sums.out,
        items,
        count,
        isOwn,
        untilCheck: check?.closedAt.toISOString() ?? null,
      };
    }),
  );

/** نقد خرج من هذا الصندوق وسيعدّه من يسأل: كشفه يقول له كم أُرسل */
async function assertNotComing(tx: Tx, actor: Actor, ownerId: string): Promise<void> {
  if (!receivesCash(actor)) return;
  const [coming] = await tx
    .select({ id: cashTransfers.id })
    .from(cashTransfers)
    .where(
      and(
        eq(cashTransfers.status, "sent"),
        eq(cashTransfers.senderId, ownerId),
        or(eq(cashTransfers.receiverId, actor.id), isNull(cashTransfers.receiverId)),
      ),
    )
    .limit(1);
  if (coming) {
    throw new AppError(
      409,
      "cash_not_counted",
      "أرسل صاحب هذا الصندوق نقداً ينتظر من يعدّه. يُفتح كشفه بعد استلامه",
    );
  }
}

async function movedFrom(tx: Tx, accountId: number, from: string, last: number): Promise<number> {
  const [row] = await tx
    .select({ sum: sql<number>`coalesce(sum(${ledgerLines.amount}), 0)`.mapWith(Number) })
    .from(ledgerLines)
    .where(
      and(
        eq(ledgerLines.accountId, accountId),
        lte(ledgerLines.entryId, last),
        ...onDays(ledgerLines.at, from, undefined),
      ),
    );
  return row?.sum ?? 0;
}

async function balanceBefore(tx: Tx, { id, balance }: BoxRow, from: string): Promise<number> {
  const [row] = await tx
    .select({ sum: sql<number>`coalesce(sum(${ledgerDays.amount}), 0)`.mapWith(Number) })
    .from(ledgerDays)
    .where(and(eq(ledgerDays.accountId, id), sql`${ledgerDays.day} >= ${from}`));
  return balance - (row?.sum ?? 0);
}

/** الأقدم أولاً، ومع كل حركة ما بقي بعدها. limit آخر قيد يراه صاحبه */
async function linesOf(
  tx: Tx,
  accountId: number,
  { from, to, page }: z.output<typeof boxStatementQuery>,
  limit: number | null,
  opening: number,
  size: number,
) {
  // الكشف وتفصيله من الأسطر نفسها وفي لقطة واحدة، حتى لو وصل نقد أثناء القراءة.
  const visible = tx.$with("visible_box_lines").as(
    tx
      .select({
        entryId: ledgerLines.entryId,
        at: ledgerLines.at,
        position: ledgerLines.position,
        amount: ledgerLines.amount,
      })
      .from(ledgerLines)
      .where(
        and(
          eq(ledgerLines.accountId, accountId),
          limit === null ? undefined : lte(ledgerLines.entryId, limit),
          ...onDays(ledgerLines.at, from, to),
        ),
      ),
  );
  const { amount, at, entryId, position } = visible;
  const grouped = tx.$with("kind_totals").as(
    tx
      .select({
        kind: ledgerEntries.kind,
        count: sql<number>`count(*)::int`.as("count"),
        in: sql<number>`sum(greatest(${amount}, 0))`.as("in"),
        out: sql<number>`-sum(least(${amount}, 0))`.as("out"),
        net: sql<number>`sum(${amount})`.as("net"),
      })
      .from(visible)
      .innerJoin(ledgerEntries, and(eq(ledgerEntries.id, entryId), eq(ledgerEntries.at, at)))
      .groupBy(ledgerEntries.kind),
  );
  const byTime = sql`${at}, ${entryId}, ${position}`;
  const lines = tx
    .select({
      entryId,
      at,
      position,
      amount,
      moved: sql<number>`sum(${amount}) over (order by ${byTime})`.mapWith(Number).as("moved"),
    })
    .from(visible)
    .orderBy(byTime)
    .limit(size)
    .offset((page - 1) * size)
    .as("box_lines");
  const other = otherSide(tx, lines, accountId);
  const rows = await tx
    .with(visible, grouped)
    .select({
      line: {
        // مرة واحدة في الصفحة ولو كان التنزيل آلاف الأسطر.
        byKind: sql<BoxStatement["byKind"] | null>`case when row_number() over (
          order by ${lines.at}, ${lines.entryId}, ${lines.position}
        ) = 1 then (select json_agg(k order by k.count desc, k.kind) from kind_totals k) end`,
        entryId: lines.entryId,
        at: lines.at,
        amount: lines.amount,
        moved: lines.moved,
      },
      kind: ledgerEntries.kind,
      documentId: ledgerEntries.documentId,
      actorName: ledgerEntries.actorName,
      note: ledgerEntries.note,
      shipmentNumber: shipments.number,
      difference: DIFFERENCE_PAPER,
      otherName: other.name,
      carrierId: other.carrierId,
    })
    .from(lines)
    .innerJoin(
      ledgerEntries,
      and(eq(ledgerEntries.id, lines.entryId), eq(ledgerEntries.at, lines.at)),
    )
    .leftJoin(shipments, eq(shipments.id, ledgerEntries.shipmentId))
    .leftJoinLateral(other, sql`true`)
    .orderBy(asc(lines.at), asc(lines.entryId), asc(lines.position));
  const byKind = rows[0]?.line.byKind ?? [];
  return {
    byKind,
    in: byKind.reduce((sum, row) => sum + row.in, 0),
    out: byKind.reduce((sum, row) => sum + row.out, 0),
    count: byKind.reduce((sum, row) => sum + row.count, 0),
    items: rows.map(({ line, actorName, otherName, note, ...about }) => ({
      entryId: line.entryId,
      at: line.at.toISOString(),
      kind: about.kind,
      amount: line.amount,
      balance: opening + line.moved,
      otherName,
      actorName,
      note,
      paper: paperOf(about),
    })),
  };
}

/** الطرف الآخر في القيد: التاجر أو الشركة، ثم المندوب أو الموظف */
function otherSide(tx: Tx, line: Record<"entryId" | "at", PgColumn>, accountId: number) {
  const side = aliasedTable(ledgerLines, "side");
  const party = aliasedTable(accounts, "party");
  const person = aliasedTable(users, "person");
  const box = aliasedTable(accounts, "box");
  return tx
    .select({
      name: sql<string | null>`coalesce(${merchants.name}, ${person.fullName})`.as("other_name"),
      carrierId: sql<number | null>`case when ${party.kind} = 'carrier_due'
        then ${party.merchantId} end`.as("other_carrier_id"),
    })
    .from(side)
    .innerJoin(party, eq(party.id, side.accountId))
    .innerJoin(box, eq(box.id, accountId))
    .leftJoin(merchants, eq(merchants.id, party.merchantId))
    .leftJoin(person, and(eq(person.id, party.userId), sql`${person.id} <> ${box.userId}`))
    .where(
      and(
        eq(side.entryId, line.entryId),
        eq(side.at, line.at),
        sql`coalesce(${merchants.name}, ${person.fullName}) is not null`,
      ),
    )
    .orderBy(asc(side.position))
    .limit(1)
    .as("other");
}
