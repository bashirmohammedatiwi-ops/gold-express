/**
 * الكتابة في الدفتر. القيد يُكتب باسم من نفذه، لكن بصلاحية النظام:
 * المندوب يسلّم شحنة فتتغير حسابات لا يحق له أن يراها. القاعدة ترفض قيداً مجموعه غير الصفر.
 */
import {
  type AccountKind,
  type Box,
  balanceOf,
  type EntryKind,
  type Line,
  signed,
} from "@dahab/shared";
import { and, asc, eq, isNull, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { elevated, type Tx } from "../db/client.ts";
import { accounts } from "../db/schema/index.ts";
import type { Actor } from "./actor.ts";
import { AppError } from "./errors.ts";

interface Entry {
  kind: EntryKind;
  at: Date;
  /** null لما يحدث في الإدارة العامة */
  branchId: number | null;
  actor: Pick<Actor, "id" | "fullName"> | null;
  lines: readonly Line[];
  shipmentId?: number;
  documentId?: number;
  note?: string | null;
}

export async function postEntry(tx: Tx, entry: Entry): Promise<void> {
  const lines = entry.lines.map((line) => ({
    kind: line.account,
    branch_id: line.branchId ?? null,
    user_id: line.userId ?? null,
    merchant_id: line.merchantId ?? null,
    amount: signed(line),
  }));
  await elevated(tx, () =>
    tx.execute(sql`select post_entry(${entry.kind}, ${entry.at.toISOString()}::timestamptz,
      ${entry.branchId}::int, ${entry.shipmentId ?? null}::bigint, ${entry.documentId ?? null}::int,
      ${entry.actor?.id ?? null}::uuid, ${entry.actor?.fullName ?? null}, ${entry.note ?? null},
      ${JSON.stringify(lines)}::jsonb)`),
  );
}

const same = (column: PgColumn, value: number | string | null | undefined): SQL =>
  value === null || value === undefined ? isNull(column) : eq(column, value);

/** رصيد حساب الآن كما يقرؤه الناس. صفر إذا لم يتحرك بعد. من يناديها يفحص حق من يراه */
export function balance(
  tx: Tx,
  account: AccountKind,
  owner: Omit<Line, "account" | "change">,
): Promise<number> {
  return elevated(tx, async () => {
    const [row] = await tx
      .select({ balance: accounts.balance })
      .from(accounts)
      .where(
        and(
          eq(accounts.kind, account),
          same(accounts.branchId, owner.branchId),
          same(accounts.userId, owner.userId),
          same(accounts.merchantId, owner.merchantId),
        ),
      );
    return balanceOf(account, row?.balance ?? 0);
  });
}

/** صندوق من ينفذ: في فرعه، أو في الإدارة العامة */
export const boxOf = ({ id, branchId }: Pick<Actor, "id" | "branchId">): Box => ({
  branchId,
  userId: id,
});

/** ينتظر كل من يحرّك هذه الصناديق حتى تنتهي هذه المعاملة، فلا يتغير رصيد ونحن نعدّ */
export const lockBoxes = (tx: Tx, where: SQL | undefined) =>
  elevated(tx, () =>
    tx
      .select({ id: accounts.id, ownerId: accounts.userId, balance: accounts.balance })
      .from(accounts)
      .where(and(eq(accounts.kind, "cash_box"), where))
      .orderBy(asc(accounts.id))
      .for("update"),
  );

/** رصيد صندوق واحد وهو مقفل. صفر لمن لم يستلم نقداً بعد */
export async function lockBox(tx: Tx, box: Box): Promise<number> {
  const [row] = await lockBoxes(
    tx,
    and(same(accounts.branchId, box.branchId), same(accounts.userId, box.userId)),
  );
  return row?.balance ?? 0;
}

export const boxTooSmall = () => new AppError(409, "box_too_small", "النقد في صندوقك لا يكفي");
