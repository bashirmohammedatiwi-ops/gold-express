/**
 * حساب كل فرع مع الإدارة: كل توريد وتمويل، وما كتبه الدفتر على صندوق كل طرف. لا جدول غير الدفتر:
 * المبالغ من أسطر الصناديق، ومن النقل نفسه أسماؤه وأوقاته. وكله بيوم الإرسال.
 */
import type {
  SettlementLine,
  SettlementStatement,
  SettlementSums,
  Settlements,
  settlementStatementQuery,
  settlementsQuery,
} from "@dahab/shared";
import { addDays, can } from "@dahab/shared";
import { and, asc, eq, inArray, ne, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { accounts, cashTransfers, ledgerEntries, ledgerLines } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { endOf, startOf } from "../../lib/today.ts";
import { branchesOf } from "../reports/report-places.ts";
import { onDays } from "../shipments/shipment-filters.ts";
import { isBlind } from "../transfers/transfer-rules.ts";

type Period = z.output<typeof settlementsQuery>;

const isKind = (kind: "transfer_sent" | "transfer_received") => eq(ledgerEntries.kind, kind);
const inBoxes = (where: SQL | undefined) =>
  sql<number>`sum(abs(${ledgerLines.amount})) filter (where ${where})`.mapWith(Number);

/**
 * ما سجله الدفتر على صندوقي الطرفين في كل نقل خرج نقده في هذه الأيام، ومنه ما لم يصل بعد.
 * مرور واحد على القيود: ربط ما خرج بما وصل يقرأ ملايين الأسطر في شهر الشركة كلها.
 */
function movesOf(tx: Tx, ids: number[], { from, to }: { from?: string; to: string }) {
  const end = endOf(to);
  // قد يصل النقد بعد آخر يوم، ولا يُقرأ ما بعد وصول آخره
  const lastCame = sql`(select max(t.received_at) + interval '1 minute' from cash_transfers t
    where ${inArray(sql`t.branch_id`, ids)} and ${and(...onDays(sql`t.sent_at`, from, to))})`;
  const sent = inBoxes(sql`${isKind("transfer_sent")} and ${ledgerEntries.at} < ${end}`);
  return (
    tx
      .select({
        transferId: sql<number>`${ledgerEntries.documentId}`.as("transfer_id"),
        sent: sent.as("sent_amount"),
        /** null لم يُستلم بعد */
        arrived: inBoxes(isKind("transfer_received")).as("arrived_amount"),
      })
      .from(ledgerEntries)
      .innerJoin(
        ledgerLines,
        and(eq(ledgerLines.entryId, ledgerEntries.id), eq(ledgerLines.at, ledgerEntries.at)),
      )
      .innerJoin(
        accounts,
        and(eq(accounts.id, ledgerLines.accountId), eq(accounts.kind, "cash_box")),
      )
      .where(
        and(
          inArray(ledgerEntries.kind, ["transfer_sent", "transfer_received"]),
          inArray(ledgerEntries.branchId, ids),
          from ? sql`${ledgerEntries.at} >= ${startOf(from)}` : undefined,
          sql`${ledgerEntries.at} < greatest(${end}, ${lastCame})`,
        ),
      )
      .groupBy(ledgerEntries.documentId)
      // وصل في هذه الأيام وخرج قبلها، فهو في مدة خروجه
      .having(sql`${sent} is not null`)
      .as("moves")
  );
}

/** التسليم بين محاسبين داخل الفرع ليس مع الإدارة */
const itsTransfer = (transferId: SQL.Aliased) =>
  and(eq(cashTransfers.id, transferId), ne(cashTransfers.kind, "handover"));

/** فيها نقد سيعدّه من يسأل: تمويل في الطريق إلى فرعه، أو توريد في الطريق إلى الإدارة */
const willCountSome = (actor: Actor): SQL<boolean> => {
  if (!can(actor, "cash.receive")) return sql`false`;
  const coming = actor.scope === "company" ? "remit" : "fund";
  return sql`coalesce(bool_or(${cashTransfers.status} = 'sent'
    and ${cashTransfers.kind} = ${coming}), false)`;
};

const EMPTY: SettlementSums = { remitted: 0, funded: 0, onTheWay: 0, missing: 0 };

export const settlementsReport = (db: Db, actor: Actor, query: Period): Promise<Settlements> =>
  db.asActor(actor, async (tx) => {
    const places = await branchesOf(tx, actor, query);
    const moves = movesOf(
      tx,
      places.map(({ id }) => id),
      query,
    );
    const isOpen = eq(cashTransfers.status, "sent");
    const sumOf = (amount: SQL, where: SQL) =>
      sql<number>`coalesce(sum(${amount}) filter (where ${where}), 0)`.mapWith(Number);
    // صندوق الإدارة لا يراه الفرع، والفروع هنا في نطاقه وحده
    const rows = await elevated(tx, () =>
      tx
        .select({
          branchId: cashTransfers.branchId,
          remitted: sumOf(sql`${moves.sent}`, eq(cashTransfers.kind, "remit")),
          funded: sumOf(sql`${moves.sent}`, eq(cashTransfers.kind, "fund")),
          onTheWay: sumOf(sql`${moves.sent}`, isOpen),
          missing: sumOf(
            sql`greatest(${moves.sent} - coalesce(${moves.arrived}, 0), 0)`,
            eq(cashTransfers.status, "received"),
          ),
          hides: willCountSome(actor),
        })
        .from(moves)
        .innerJoin(cashTransfers, itsTransfer(moves.transferId))
        .groupBy(cashTransfers.branchId),
    );
    const items = places
      .map(({ id, name, regionName }) => {
        const row = rows.find((one) => one.branchId === id);
        const { remitted, funded, onTheWay, missing } = row ?? EMPTY;
        const sums = { remitted, funded, onTheWay, missing };
        return { id, name, regionName, ...(row?.hides ? hidden(actor, sums) : sums) };
      })
      .filter(({ remitted, funded }) => remitted !== 0 || funded !== 0);
    return { items, total: sumAll(items) };
  });

/** الطرف الذي سيعدّه وما في الطريق. ما بقي يعرفه */
const hidden = (actor: Actor, sums: SettlementSums): SettlementSums => ({
  ...sums,
  ...(actor.scope === "company" ? { remitted: null } : { funded: null }),
  onTheWay: null,
});

/** مجموع فيه مبلغ مخفي مخفي مثله */
const sumAll = (rows: readonly SettlementSums[]): SettlementSums => {
  const total = (key: "remitted" | "funded" | "onTheWay") =>
    rows.reduce<number | null>((sum, row) => {
      const value = row[key];
      return sum === null || value === null ? null : sum + value;
    }, 0);
  return {
    remitted: total("remitted"),
    funded: total("funded"),
    onTheWay: total("onTheWay"),
    missing: rows.reduce((sum, { missing }) => sum + missing, 0),
  };
};

export const settlementStatement = (
  db: Db,
  actor: Actor,
  query: z.output<typeof settlementStatementQuery>,
): Promise<SettlementStatement> =>
  db.asActor(actor, async (tx) => {
    const [branch] = await branchesOf(tx, actor, query);
    if (!branch) throw notFound("الفرع");
    const moves = movesOf(tx, [branch.id], query);
    const rows = await elevated(tx, () =>
      tx
        .select({ row: cashTransfers, sent: moves.sent, arrived: moves.arrived })
        .from(moves)
        .innerJoin(cashTransfers, itsTransfer(moves.transferId))
        .orderBy(asc(cashTransfers.sentAt), asc(cashTransfers.id)),
    );
    const opening = await elevated(tx, () => openingOf(tx, actor, branch.id, query.from));
    let balance: number | null = opening;
    const items = rows.map(({ row, sent: out, arrived: came }): SettlementLine => {
      const isRemit = row.kind === "remit";
      const isHidden = isBlind(actor, row, 0);
      if (balance !== null) balance = isHidden ? null : balance + (isRemit ? out : -out);
      const gave = { debit: 0, credit: out };
      const took = { debit: came ?? 0, credit: 0 };
      return {
        transferId: row.id,
        kind: isRemit ? "remit" : "fund",
        sentAt: (row.sentAt ?? row.createdAt).toISOString(),
        senderName: row.senderName,
        receivedAt: row.receivedAt?.toISOString() ?? null,
        receiverName: row.receiverName,
        branch: isHidden ? null : isRemit ? gave : took,
        office: isHidden ? null : isRemit ? took : gave,
        onTheWay: isHidden ? null : row.status === "sent" ? out : 0,
        missing: row.status === "received" ? Math.max(0, out - (came ?? 0)) : 0,
        balance,
      };
    });
    return {
      branchName: branch.name,
      opening,
      items,
      closing: balance,
      total: sumAll(
        items.map(({ kind, branch: own, office, onTheWay, missing }) => ({
          remitted: kind === "remit" ? (own?.credit ?? null) : 0,
          funded: kind === "fund" ? (office?.credit ?? null) : 0,
          onTheWay,
          missing,
        })),
      ),
    };
  });

/** صافي ما خرج من الفرع إلى الإدارة قبل هذا اليوم */
async function openingOf(
  tx: Tx,
  actor: Actor,
  branchId: number,
  from: string,
): Promise<number | null> {
  const moves = movesOf(tx, [branchId], { to: addDays(from, -1) });
  const [row] = await tx
    .select({
      net: sql<number>`coalesce(sum(case ${cashTransfers.kind} when 'remit' then ${moves.sent}
        else -${moves.sent} end), 0)`.mapWith(Number),
      hides: willCountSome(actor),
    })
    .from(moves)
    .innerJoin(cashTransfers, itsTransfer(moves.transferId));
  return row?.hides ? null : (row?.net ?? 0);
}
