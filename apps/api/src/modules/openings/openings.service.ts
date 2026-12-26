/** نقل فرع من النظام القديم: بدؤه، وحاله، وأسطر ملفاته، وتوقيع مديره */
import {
  can,
  maskPhone,
  OPENING_PHONE_COLUMN,
  type Opening,
  type OpeningFileKind,
  type OpeningPerson,
  type OpeningRowShown,
  type OpeningSummary,
  type openingRowsQuery,
  usesOldSystem,
} from "@dahab/shared";
import { and, asc, desc, eq, gt, isNotNull, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { auditLog, branches, openingFiles, openingRows, openings } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { branchesInScope, inBranches } from "../../lib/scope.ts";
import type { OpeningRecord } from "./opening-rows.ts";
import { checksOf, IS_ABSENT, readState } from "./opening-state.ts";
import {
  labelOf,
  lockDraft,
  matchersOf,
  openingFor,
  saveOpening,
  uploadersOf,
} from "./opening-store.ts";
import { isBlind, summaryOf, viewFor } from "./opening-view.ts";
import { staffOf } from "./opening-world.ts";

const LIST = 100;
const ROWS = 100;
/** فيها أرصدة التجار */
const MONEY_FILES = ["dues", "disputes"];

export async function viewOpening(tx: Tx, actor: Actor, id: number): Promise<Opening> {
  const row = await openingFor(tx, actor, id);
  const { label } = await labelOf(tx, row);
  return elevated(tx, async () =>
    viewFor(actor, await readState(tx, row), {
      branchName: label,
      removedBefore: await removedBefore(tx, row),
    }),
  );
}

/** دفعة قبلها حُذفت بعد أن ظهر الفرق: يراها من يوافق قبل أن يصدّق المطابقة */
async function removedBefore(
  tx: Tx,
  { branchId }: OpeningRecord,
): Promise<Opening["removedBefore"]> {
  const [row] = await tx
    .select({ at: auditLog.at, byName: auditLog.actorName })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.branchId, branchId),
        eq(auditLog.action, "opening.deleted"),
        sql`(${auditLog.after} ->> 'hadFigures')::boolean`,
      ),
    )
    .orderBy(desc(auditLog.at))
    .limit(1);
  return row ? { at: row.at.toISOString(), byName: row.byName ?? "" } : null;
}

export class Openings {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(actor: Actor): Promise<OpeningSummary[]> {
    return this.#db.asActor(actor, async (tx) => {
      const rows = await tx
        .select({ opening: openings, branchName: branches.name })
        .from(openings)
        .innerJoin(branches, eq(branches.id, openings.branchId))
        .where(inBranches(actor, openings.branchId))
        .orderBy(desc(openings.id))
        .limit(LIST);
      return rows.map(({ opening, branchName }) => summaryOf(opening, branchName));
    });
  }

  get(actor: Actor, id: number): Promise<Opening> {
    return this.#db.asActor(actor, (tx) => viewOpening(tx, actor, id));
  }

  people(actor: Actor, id: number): Promise<OpeningPerson[]> {
    return this.#db.asActor(actor, async (tx) => {
      const { branchId } = await openingFor(tx, actor, id);
      return elevated(tx, () => staffOf(tx, branchId));
    });
  }

  start(actor: Actor, branchId: number, meta: RequestMeta): Promise<Opening> {
    return this.#db.asActor(actor, async (tx) => {
      // يقفله، فلا تتغير حاله وهي تبدأ
      const [branch] = await elevated(tx, () =>
        tx
          .select()
          .from(branches)
          .where(and(eq(branches.id, branchId), branchesInScope(actor)))
          .for("share"),
      );
      if (!branch?.isActive) throw invalidField("branchId", "الفرع غير موجود أو متوقف");
      if (!usesOldSystem(branch.stage)) {
        throw invalidField("branchId", "هذا الفرع لا يعمل على النظام القديم، فلا شيء يُنقل منه");
      }
      const { id } = await elevated(tx, async () => {
        const [row] = await tx
          .insert(openings)
          .values({ branchId, startedBy: actor.id })
          .onConflictDoNothing()
          .returning({ id: openings.id });
        if (!row) throw new AppError(409, "opening_exists", "لهذا الفرع دفعة نقل من قبل");
        return row;
      });
      await writeAudit(tx, meta, {
        ...{ actor, action: "opening.started", branchId },
        entity: { id, label: branch.name },
      });
      return viewOpening(tx, actor, id);
    });
  }

  /** قبل الموافقة لا أثر لها في الدفتر، فتُمسح كلها */
  remove(actor: Actor, id: number, meta: RequestMeta): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const row = await lockDraft(tx, actor, id);
      const hadFigures = row.figuresBy !== null;
      // من رأى الفرق لا يمحوه ليبدأ بأرقام مطابقة
      if (hadFigures && !can(actor, "openings.approve")) {
        throw forbidden("دخلت أرقام الإدارة، فيحذفها من يوافق على النقل");
      }
      const entity = await labelOf(tx, row);
      await elevated(tx, () => tx.delete(openings).where(eq(openings.id, id)));
      await writeAudit(tx, meta, {
        ...{ actor, action: "opening.deleted", entity, branchId: row.branchId },
        after: { hadFigures },
      });
    });
  }

  /** أسطر ملف. يفتحها من رفعه والإدارة وحدهما */
  rows(actor: Actor, id: number, query: z.output<typeof openingRowsQuery>, size = ROWS) {
    return this.#db.asActor(actor, async (tx): Promise<OpeningRowShown[]> => {
      const { kind, only, after } = query;
      const row = await openingFor(tx, actor, id);
      const isUploader = await assertReads(tx, actor, row, kind);
      const hides = kind === "shipments" && !isUploader && !actor.seesPhones;
      const wanted: Record<NonNullable<typeof only>, SQL | undefined> = {
        refused: isNotNull(openingRows.problem),
        missing: sql`exists (select 1 from opening_rows r where r.opening_id = ${openingRows.openingId}
          and r.kind = ${openingRows.kind} and r.line = ${openingRows.line} and ${IS_ABSENT})`,
        repriced: sql`${openingRows.price} <> (${openingRows.fields} ->> 'fee')::bigint`,
      };
      const isThere = {
        merchants: sql<boolean>`exists (select 1 from merchants m
          where m.old_number = opening_rows.fields ->> 'oldNumber')`,
        staff: sql<boolean>`exists (select 1 from users u
          where u.phone = opening_rows.fields ->> 'phone')`,
      };
      const rows = await elevated(tx, () =>
        tx
          .select({
            line: openingRows.line,
            cells: openingRows.cells,
            problem: openingRows.problem,
            number: openingRows.number,
            price: openingRows.price,
            hasAccount: kind === "merchants" || kind === "staff" ? isThere[kind] : sql<null>`null`,
          })
          .from(openingRows)
          .where(
            and(
              eq(openingRows.openingId, id),
              eq(openingRows.kind, kind),
              gt(openingRows.line, after),
              only && wanted[only],
            ),
          )
          .orderBy(asc(openingRows.line))
          .limit(size),
      );
      return hides ? rows.map(hidePhone) : rows;
    });
  }

  /** يوقّع المدير بعد أن تصح الملفات وتُعدّ الصناديق. وأي تغيير بعده يمحو توقيعه */
  sign(actor: Actor, id: number, meta: RequestMeta): Promise<Opening> {
    return this.#db.asActor(actor, async (tx) => {
      const row = await lockDraft(tx, actor, id);
      if (row.branchId !== actor.branchId) throw forbidden("يوقّعها مدير الفرع نفسه");
      if ([...(await matchersOf(tx, row)), ...(await uploadersOf(tx, id))].includes(actor.id)) {
        throw forbidden("من رفع ملفاتها أو أدخل أرقام مطابقتها لا يوقّعها");
      }
      const state = await elevated(tx, () => readState(tx, row));
      const { files, merchants } = checksOf(state);
      const waiting = state.counts.filter((c) => !c.isCourier && c.witnessId === null);
      const left = [
        files.detail,
        merchants.detail,
        waiting.length > 0 || state.counts.every((c) => c.isCourier)
          ? "كل صندوق يُعدّ أمام شاهد أولاً"
          : null,
      ].find((detail) => detail !== null);
      if (left) throw new AppError(409, "opening_not_ready", left);
      await saveOpening(tx, id, {
        ...{ status: "signed", signedBy: actor.id, signedByName: actor.fullName },
        signedAt: new Date(),
      });
      await writeAudit(tx, meta, {
        ...{ actor, action: "opening.signed", branchId: row.branchId },
        entity: await labelOf(tx, row),
      });
      return viewOpening(tx, actor, id);
    });
  }
}

const hidePhone = ({ cells, ...row }: OpeningRowShown): OpeningRowShown => ({
  ...row,
  cells: cells.map((cell, i) => (i === OPENING_PHONE_COLUMN ? maskPhone(cell) : cell)),
});

/** يرجع هل هو من رفعه: ملفه عنده، فلا يُخفى عنه منه شيء */
export async function assertReads(
  tx: Tx,
  actor: Actor,
  row: OpeningRecord,
  kind: OpeningFileKind,
): Promise<boolean> {
  const [file] = await tx
    .select()
    .from(openingFiles)
    .where(and(eq(openingFiles.openingId, row.id), eq(openingFiles.kind, kind)));
  if (!file || row.filesDeletedAt) throw notFound("الملف");
  if (actor.scope !== "company" && file.uploadedBy !== actor.id) {
    throw forbidden("يفتح الملف من رفعه والإدارة العامة");
  }
  if (isBlind(actor, row) && MONEY_FILES.includes(kind) && file.uploadedBy !== actor.id) {
    throw forbidden("تُدخل الإدارة أرقامها أولاً، ثم ترى أرصدة الفرع");
  }
  return file.uploadedBy === actor.id;
}
