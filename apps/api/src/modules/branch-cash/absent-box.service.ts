/**
 * صندوق صاحبه غائب أو موقوف. يعدّه المدير، ويشهد موظف آخر من حسابه، فلا يوقف إقفال الفرع.
 * الفرق قضية باسم صاحب الصندوق، والنقد يبقى في مكانه أو ينتقل إلى صندوق الشاهد.
 */
import {
  type absentBoxBody,
  type BoxCheck,
  type boxWitnessBody,
  can,
  receivingEntries,
  sendingEntries,
} from "@dahab/shared";
import { and, eq, isNull, or } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { accounts, boxChecks, cashTransfers, users } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { forbidden, notFound } from "../../lib/errors.ts";
import { lockBoxes, postEntry } from "../../lib/ledger.ts";
import { inBranches } from "../../lib/scope.ts";
import { NOT_ASKED, oldSystemAnswer } from "../cash/counting.ts";
import {
  type CheckRow,
  checksWhere,
  countBox,
  counterOf,
  countersOf,
  settleCheck,
  viewCheck,
} from "./box-checks.service.ts";

export class AbsentBoxService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  count(
    actor: Actor,
    { ownerId, branchId, notes, oldSystem }: z.output<typeof absentBoxBody>,
  ): Promise<BoxCheck> {
    return this.#db.asActor(actor, async (tx) => {
      if (ownerId === actor.id) throw forbidden("صندوقك تجرده أنت من شاشة «جرد الصندوق»");
      const owner = await ownerOf(tx, actor, ownerId, branchId);
      const old = await oldSystemAnswer(tx, branchId, oldSystem);
      const row = await countBox(tx, { ...owner, branchId }, actor, notes, old);
      return viewCheck(tx, actor, row.id);
    });
  }

  /** ما ينتظر شهادة هذا المستخدم */
  toWitness(actor: Actor): Promise<BoxCheck[]> {
    return this.#db.asActor(actor, (tx) =>
      elevated(tx, async () => {
        const here = and(inBranches(actor, boxChecks.branchId), isNull(boxChecks.closedAt));
        const waiting = (await checksWhere(tx, actor, here)).filter(
          ({ waitsFor, ownerId }) => waitsFor === "witness" && ownerId !== actor.id,
        );
        const counters = await countersOf(
          tx,
          waiting.map(({ id }) => id),
        );
        return waiting.filter(({ id }) => counters.get(id) !== actor.id);
      }),
    );
  }

  witness(
    actor: Actor,
    id: number,
    { takesCash, note }: z.output<typeof boxWitnessBody>,
    meta: RequestMeta,
  ): Promise<BoxCheck> {
    return this.#db.asActor(actor, async (tx) => {
      const row = await waitingCheck(tx, actor, id, takesCash);
      const counterId = await counterOf(tx, id);
      if ([row.ownerId, counterId].includes(actor.id)) {
        throw forbidden("يشهد عليه غير صاحبه وغير من عدّه");
      }
      if (counterId === row.ownerId) throw notFound("الجرد");
      if (takesCash && !(can(actor, "cash.receive") && actor.branchId === row.branchId)) {
        throw forbidden("يستلم النقد موظف نقد في الفرع نفسه");
      }
      await settleCheck(tx, actor, row, note);
      if (takesCash && row.counted > 0) await moveTo(tx, actor, row, counterId, note);
      await writeAudit(tx, meta, {
        actor,
        action: "cash.absent_box_checked",
        entity: { id, label: row.ownerName },
        branchId: row.branchId,
        after: { counted: row.counted, difference: row.counted - row.expected, takesCash, note },
      });
      return viewCheck(tx, actor, id);
    });
  }
}

/** لصاحبه صندوق في هذا الفرع، ولو أُوقف أو نُقل */
async function ownerOf(tx: Tx, actor: Actor, ownerId: string, branchId: number) {
  const [owner] = await elevated(tx, () =>
    tx
      .select({ id: users.id, fullName: users.fullName })
      .from(accounts)
      .innerJoin(users, eq(users.id, accounts.userId))
      .where(
        and(
          eq(accounts.kind, "cash_box"),
          eq(accounts.userId, ownerId),
          eq(accounts.branchId, branchId),
          inBranches(actor, accounts.branchId),
        ),
      ),
  );
  if (!owner) throw notFound("الصندوق");
  return owner;
}

/** صندوق الغائب أولاً مع صندوق من يستلم، بترتيب واحد، ثم الجرد نفسه */
async function waitingCheck(
  tx: Tx,
  actor: Actor,
  id: number,
  takesCash: boolean,
): Promise<CheckRow> {
  const where = and(
    eq(boxChecks.id, id),
    isNull(boxChecks.closedAt),
    inBranches(actor, boxChecks.branchId),
  );
  const read = () => elevated(tx, () => tx.select().from(boxChecks).where(where));
  const [seen] = await read();
  if (!seen || seen.branchId === null) throw notFound("الجرد");
  await lockBoxes(
    tx,
    and(
      eq(accounts.branchId, seen.branchId),
      or(eq(accounts.userId, seen.ownerId), takesCash ? eq(accounts.userId, actor.id) : undefined),
    ),
  );
  const [row] = await read();
  if (!row) throw notFound("الجرد");
  return row;
}

/** تسليم صندوق كأي تسليم، لكن الشاهدين عدّاه بدل صاحبه. ويبقى صندوقه مجروداً وفارغاً */
async function moveTo(
  tx: Tx,
  actor: Actor,
  { ownerId, ownerName, branchId, counted }: CheckRow,
  counterId: string,
  note: string,
): Promise<void> {
  if (branchId === null) throw new Error("the head office box has no branch to move in");
  const now = new Date();
  const move = { branchId, senderId: ownerId, sent: counted, counted };
  const entries = [
    ...sendingEntries({
      ...move,
      box: { branchId, userId: ownerId },
      inBox: counted,
      required: counted,
    }),
    ...receivingEntries({ ...move, box: { branchId, userId: actor.id } }),
  ];
  await elevated(tx, async () => {
    const { id } = onlyRow(
      await tx
        .insert(cashTransfers)
        .values({
          kind: "handover",
          branchId,
          status: "received",
          approvedBy: counterId,
          required: counted,
          senderId: ownerId,
          senderName: ownerName,
          sent: counted,
          sentAt: now,
          receiverId: actor.id,
          receiverName: actor.fullName,
          received: counted,
          receivedAt: now,
          note,
        })
        .returning({ id: cashTransfers.id }),
    );
    for (const entry of entries) {
      await postEntry(tx, { ...entry, at: now, branchId, actor, documentId: id, note });
    }
  });
  const owner = { id: ownerId, fullName: ownerName, branchId };
  const empty = await countBox(tx, owner, actor, {}, NOT_ASKED);
  await settleCheck(tx, actor, empty, note);
}
