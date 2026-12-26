/** كشوف التجار عند الموظفين: من لم يجب، ومن لم تتأكد منه الإدارة، ومن وقّع على ورقة */
import type { OpeningStatement, OpeningStatementList, openingStatementsQuery } from "@dahab/shared";
import { and, asc, eq, gt, isNotNull, isNull, type SQL } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { merchants, openingCalls, openingStatements, openings } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, notFound } from "../../lib/errors.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { inBranches } from "../../lib/scope.ts";
import { uploadersOf } from "../openings/opening-store.ts";
import { lockStatement, type Opened, refreshWaits, saveStatement } from "./statement-store.ts";

type Query = z.output<typeof openingStatementsQuery>;
const VIEWS: Record<NonNullable<Query["view"]>, SQL | undefined> = {
  silent: isNull(openingStatements.answer),
  unconfirmed: isNull(openingStatements.confirmedAt),
  objected: eq(openingStatements.answer, "objected"),
  agreed: eq(openingStatements.answer, "agreed"),
};

export class OpeningStatements {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(
    actor: Actor,
    { openingId, view, cursor }: Query,
    size = PAGE,
  ): Promise<OpeningStatementList> {
    const where = and(
      eq(openingStatements.openingId, openingId),
      view && VIEWS[view],
      cursor === undefined ? undefined : gt(openingStatements.merchantId, cursor),
    );
    return this.#db.asActor(actor, async (tx) =>
      pageOf(await read(tx, actor, where, size + 1), ({ merchantId }) => merchantId, size),
    );
  }

  /** اتصلت به الإدارة بعد النقل وتأكدت. موافقته من تطبيقه لا تكفي: هاتفه جاء من ملف الفرع */
  confirm(actor: Actor, merchantId: number, note: string, meta: RequestMeta) {
    return this.#change(actor, merchantId, meta, async (tx, { statement }) => {
      if (actor.scope !== "company") throw forbidden("تتأكد منه الإدارة العامة");
      if (statement.confirmedAt) throw new AppError(409, "confirmed", "تأكدنا من رصيده من قبل");
      if (statement.paperBy === actor.id) throw forbidden("سجّلت ورقته، فيتأكد من رصيده غيرك");
      await saveStatement(tx, statement, {
        ...{ confirmedAt: new Date(), confirmedBy: actor.id, confirmedByName: actor.fullName },
        confirmNote: note,
      });
      return { action: "opening.confirmed" as const, after: { note } };
    });
  }

  /** وقّع على كشفه في الفرع بدل تطبيقه */
  sign(actor: Actor, merchantId: number, paper: string, meta: RequestMeta) {
    return this.#change(actor, merchantId, meta, async (tx, { statement }) => {
      if (statement.answer) throw new AppError(409, "answered", "أجاب على كشفه من قبل");
      if (statement.confirmedBy === actor.id) {
        throw forbidden("تأكدت من رصيده، فيسجّل ورقته غيرك");
      }
      await saveStatement(tx, statement, {
        ...{ answer: "agreed", answeredAt: new Date(), answeredByName: actor.fullName },
        ...{ paper, paperBy: actor.id },
      });
      return { action: "opening.paper_signed" as const, after: { paper } };
    });
  }

  #change(
    actor: Actor,
    merchantId: number,
    meta: RequestMeta,
    run: (
      tx: Tx,
      opened: Opened,
    ) => Promise<Pick<Parameters<typeof writeAudit>[2], "action" | "after">>,
  ): Promise<OpeningStatement> {
    return this.#db.asActor(actor, async (tx) => {
      const mine = and(
        eq(openingStatements.merchantId, merchantId),
        eq(openings.status, "approved"),
      );
      const [seen] = await read(tx, actor, mine, 1);
      if (!seen) throw notFound("كشف الرصيد القديم");
      const event = await elevated(tx, async () => {
        const opened = await lockStatement(tx, merchantId);
        // كتب الرصيد في الملف، فلا يشهد هو على صحته
        if ((await uploadersOf(tx, opened.opening.id)).includes(actor.id)) {
          throw forbidden("رفعت ملفات هذا الفرع، فيفعلها غيرك");
        }
        const done = await run(tx, opened);
        await refreshWaits(tx, merchantId);
        return { ...done, branchId: opened.opening.branchId };
      });
      const entity = { id: merchantId, label: seen.merchantName };
      await writeAudit(tx, meta, { ...event, actor, merchantId, entity });
      const [now] = await read(tx, actor, mine, 1);
      return now ?? seen;
    });
  }
}

async function read(
  tx: Tx,
  actor: Actor,
  where: SQL | undefined,
  limit: number,
): Promise<OpeningStatement[]> {
  const rows = await tx
    .select({ statement: openingStatements, merchantName: merchants.name, call: openingCalls })
    .from(openingStatements)
    .innerJoin(openings, eq(openings.id, openingStatements.openingId))
    .innerJoin(merchants, eq(merchants.id, openingStatements.merchantId))
    .leftJoin(
      openingCalls,
      and(
        eq(openingCalls.openingId, openingStatements.openingId),
        eq(openingCalls.merchantId, openingStatements.merchantId),
      ),
    )
    .where(and(where, isNotNull(openings.approvedAt), inBranches(actor, openings.branchId)))
    .orderBy(asc(openingStatements.merchantId))
    .limit(limit);
  return rows.map(({ statement: s, merchantName, call }) => ({
    ...{ merchantId: s.merchantId, merchantName, balance: s.balance },
    ...{ isConfirmed: s.confirmedAt !== null, confirmedByName: s.confirmedByName },
    ...{ answer: s.answer, answeredAt: s.answeredAt?.toISOString() ?? null },
    ...{ answeredByName: s.answeredByName, paper: s.paper },
    // ما قاله للإدارة ليلة النقل ليس للفرع
    call:
      call && actor.scope === "company"
        ? {
            ...{ result: call.result, amount: call.amount, note: call.note },
            byName: call.calledByName,
          }
        : null,
  }));
}
