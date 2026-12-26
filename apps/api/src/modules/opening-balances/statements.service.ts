/** كشوف التجار عند الموظفين: من لم يجب، ومن لم تتأكد منه الإدارة، ومن وقّع على ورقة */
import type { OpeningStatement, OpeningStatementList, openingStatementsQuery } from "@dahab/shared";
import { and, asc, eq, gt, isNotNull, isNull, type SQL } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import {
  merchants,
  openingCalls,
  openingPapers,
  openingStatements,
  openings,
  photos,
} from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, notFound } from "../../lib/errors.ts";
import type { FileStore } from "../../lib/file-store.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { inBranches } from "../../lib/scope.ts";
import {
  assertNewPhoto,
  assertNotUploader,
  hasRecorded,
  PAPER,
  paperOf,
  receivePaper,
  type SentPaper,
  savePaper,
} from "./signed-papers.ts";
import {
  lockStatement,
  type Opened,
  refreshWaits,
  type Statement,
  saveStatement,
} from "./statement-store.ts";

type Query = z.output<typeof openingStatementsQuery>;
const VIEWS: Record<NonNullable<Query["view"]>, SQL | undefined> = {
  silent: isNull(openingStatements.answer),
  unconfirmed: isNull(openingStatements.confirmedAt),
  objected: eq(openingStatements.answer, "objected"),
  agreed: eq(openingStatements.answer, "agreed"),
};

export class OpeningStatements {
  readonly #db: Db;
  readonly #photos: FileStore;

  constructor(db: Db, photos: FileStore) {
    this.#db = db;
    this.#photos = photos;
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
      if (await hasRecorded(tx, actor, statement.paperId)) {
        throw forbidden("سجّلت ورقته، فيتأكد من رصيده غيرك");
      }
      await saveStatement(tx, statement, {
        ...{ confirmedAt: new Date(), confirmedBy: actor.id, confirmedByName: actor.fullName },
        confirmNote: note,
      });
      return { action: "opening.confirmed" as const, after: { note } };
    });
  }

  /** وقّع على كشفه في الفرع بدل تطبيقه، وصورة الورقة معه */
  sign(actor: Actor, merchantId: number, sent: SentPaper, meta: RequestMeta) {
    return receivePaper(this.#photos, sent, {
      check: (hash) =>
        this.#db.asActor(actor, async (tx) => {
          const [seen] = await read(tx, actor, mine(merchantId), 1);
          if (!seen) throw notFound("كشف الرصيد القديم");
          await elevated(tx, async () => {
            const { statement, opening } = await lockStatement(tx, merchantId);
            await assertNotUploader(tx, actor, opening.id);
            assertUnanswered(statement, actor);
            await assertNewPhoto(tx, hash);
          });
        }),
      record: (kept) =>
        this.#change(actor, merchantId, meta, async (tx, { statement, opening }) => {
          assertUnanswered(statement, actor);
          const { id: openingId, branchId } = opening;
          const paperId = await savePaper(tx, actor, kept, { openingId, branchId, merchantId });
          await saveStatement(tx, statement, {
            ...{ answer: "agreed", answeredAt: new Date(), answeredByName: actor.fullName },
            paperId,
          });
          return { action: "opening.paper_signed" as const, after: { paper: kept.number } };
        }),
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
      const [seen] = await read(tx, actor, mine(merchantId), 1);
      if (!seen) throw notFound("كشف الرصيد القديم");
      const event = await elevated(tx, async () => {
        const opened = await lockStatement(tx, merchantId);
        await assertNotUploader(tx, actor, opened.opening.id);
        const done = await run(tx, opened);
        await refreshWaits(tx, merchantId);
        return { ...done, branchId: opened.opening.branchId };
      });
      const entity = { id: merchantId, label: seen.merchantName };
      await writeAudit(tx, meta, { ...event, actor, merchantId, entity });
      const [now] = await read(tx, actor, mine(merchantId), 1);
      return now ?? seen;
    });
  }
}

const mine = (merchantId: number) =>
  and(eq(openingStatements.merchantId, merchantId), eq(openings.status, "approved"));

function assertUnanswered({ answer, confirmedBy }: Statement, actor: Actor): void {
  if (answer) throw new AppError(409, "answered", "أجاب على كشفه من قبل");
  if (confirmedBy === actor.id) throw forbidden("تأكدت من رصيده، فيسجّل ورقته غيرك");
}

async function read(
  tx: Tx,
  actor: Actor,
  where: SQL | undefined,
  limit: number,
): Promise<OpeningStatement[]> {
  const rows = await tx
    .select({
      ...{ statement: openingStatements, merchantName: merchants.name, call: openingCalls },
      paper: PAPER,
    })
    .from(openingStatements)
    .innerJoin(openings, eq(openings.id, openingStatements.openingId))
    .innerJoin(merchants, eq(merchants.id, openingStatements.merchantId))
    .leftJoin(openingPapers, eq(openingPapers.id, openingStatements.paperId))
    .leftJoin(photos, eq(photos.id, openingPapers.photoId))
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
  return rows.map(({ statement: s, merchantName, call, paper }) => ({
    ...{ merchantId: s.merchantId, merchantName, balance: s.balance },
    ...{ isConfirmed: s.confirmedAt !== null, confirmedByName: s.confirmedByName },
    ...{ answer: s.answer, answeredAt: s.answeredAt?.toISOString() ?? null },
    ...{ answeredByName: s.answeredByName, paper: paperOf(paper).number },
    paperPhoto: paperOf(paper).photo,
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
