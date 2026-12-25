/** «ملفاتي»، والموافقة على ما فوق حد اليوم، وسجل من نزّل ماذا */
import {
  can,
  type downloadLogQuery,
  type ExportFile,
  type ExportRecord,
  type Scope,
} from "@dahab/shared";
import { and, desc, eq, lt, ne, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { exportFiles, regions, roles, users } from "../../db/schema/index.ts";
import type { Exporter } from "../../exports/exporter.ts";
import type { FileStore } from "../../exports/file-store.ts";
import { isStillHis } from "../../exports/preparer.ts";
import { logDownload } from "../../exports/records.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, notFound } from "../../lib/errors.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { branchNameOf, exportFilesInScope } from "../../lib/scope.ts";

type FileRow = typeof exportFiles.$inferSelect;

/** بعدها يراه من فوق المدير أيضاً، فلا ينتظر الموظف مديراً غائباً */
const ESCALATE_HOURS = 4;
const RANK: Record<Scope, number> = { branch: 0, region: 1, company: 2 };

export class ExportFilesService {
  readonly #db: Db;
  readonly #exporter: Exporter;
  readonly #store: FileStore;

  constructor(db: Db, exporter: Exporter, store: FileStore) {
    this.#db = db;
    this.#exporter = exporter;
    this.#store = store;
  }

  /** ما نزل فوراً وصل صاحبه، فلا يظهر هنا */
  mine(actor: Actor, cursor: number | undefined) {
    return this.#db.asActor(actor, async (tx) => {
      const rows = await tx
        .select()
        .from(exportFiles)
        .where(
          and(
            eq(exportFiles.userId, actor.id),
            ne(exportFiles.state, "done"),
            cursor ? lt(exportFiles.id, cursor) : undefined,
          ),
        )
        .orderBy(desc(exportFiles.id))
        .limit(PAGE + 1);
      const page = pageOf(rows, ({ id }) => id);
      return { ...page, items: page.items.map(toFile) };
    });
  }

  async open(
    actor: Actor,
    id: number,
    meta: RequestMeta,
  ): Promise<{ bytes: Buffer; fileName: string }> {
    const row = await this.#db.asActor(actor, (tx) => mineById(tx, actor, id));
    const { permissions } = this.#exporter.definitionOf(row.name);
    const maySee =
      (permissions === "own" || permissions.some((permission) => can(actor, permission))) &&
      (!row.hasPhones || can(actor, "exports.phones"));
    if (!maySee || !isStillHis(row, actor)) {
      throw forbidden("تغيّرت صلاحيتك بعد تجهيز الملف. اطلبه من جديد");
    }
    const { state, storedAs, fileName, expiresAt } = row;
    const isOpen = state === "ready" && expiresAt !== null && expiresAt > new Date();
    if (!isOpen || storedAs === null || fileName === null) {
      throw new AppError(410, "file_gone", "الملف غير متاح. اطلبه من شاشته مرة ثانية");
    }
    const bytes = await this.#store.read(storedAs);
    await this.#db.asActor(actor, (tx) => logDownload(tx, actor, meta, row));
    return { bytes, fileName };
  }

  ask(actor: Actor, id: number, meta: RequestMeta): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const row = await lock(tx, (await mineById(tx, actor, id)).id);
      if (row.state !== "over_limit") throw new AppError(409, "not_over_limit", "طُلب من قبل");
      await save(tx, id, { state: "asked", askedAt: new Date() });
      await log(tx, actor, meta, "export.asked", row);
    });
  }

  /** ما ينتظر هذا المدير: موظفوه، وما طال انتظاره عند من تحته */
  asked(actor: Actor, cursor: number | undefined) {
    const isLate = lt(exportFiles.askedAt, sql`now() - make_interval(hours => ${ESCALATE_HOURS})`);
    return this.#records(
      actor,
      and(
        eq(exportFiles.state, "asked"),
        ne(exportFiles.userId, actor.id),
        or(eq(exportFiles.approverScope, actor.scope), and(isLate, isBelow(actor))),
      ),
      cursor,
    );
  }

  /** الموافق عليه يُجهَّز بفلاتره نفسها ويظهر في «ملفاتي»، فلا يتغير بعد الموافقة */
  approve(actor: Actor, id: number, meta: RequestMeta): Promise<void> {
    return this.#decide(actor, id, async (tx, row) => {
      await save(tx, id, { ...decidedBy(actor), state: "preparing", isNotable: true });
      await log(tx, actor, meta, "export.approved", row);
    });
  }

  refuse(actor: Actor, id: number, note: string | null, meta: RequestMeta): Promise<void> {
    return this.#decide(actor, id, async (tx, row) => {
      await save(tx, id, { ...decidedBy(actor), state: "refused", answer: note });
      await log(tx, actor, meta, "export.refused", row, note);
    });
  }

  log(actor: Actor, query: z.output<typeof downloadLogQuery>, size?: number) {
    return this.#records(
      actor,
      and(
        query.branchId ? eq(exportFiles.branchId, query.branchId) : undefined,
        query.userId ? eq(exportFiles.userId, query.userId) : undefined,
        query.notable ? eq(exportFiles.isNotable, true) : undefined,
      ),
      query.cursor,
      size,
    );
  }

  #records(actor: Actor, where: SQL | undefined, cursor: number | undefined, size = PAGE) {
    return this.#db.asActor(actor, async (tx) => {
      const rows = await tx
        .select({
          row: exportFiles,
          roleLabel: roles.label,
          branchName: branchNameOf(exportFiles.branchId),
          regionName: regions.name,
          usedRows: usedBefore,
        })
        .from(exportFiles)
        .innerJoin(users, eq(users.id, exportFiles.userId))
        .innerJoin(roles, eq(roles.key, users.role))
        .leftJoin(regions, eq(regions.id, exportFiles.regionId))
        .where(
          and(exportFilesInScope(actor), where, cursor ? lt(exportFiles.id, cursor) : undefined),
        )
        .orderBy(desc(exportFiles.id))
        .limit(size + 1);
      const page = pageOf(rows, ({ row }) => row.id, size);
      return {
        ...page,
        items: page.items.map(
          ({ row, roleLabel, branchName, regionName, usedRows }): ExportRecord => ({
            ...toFile(row),
            userName: row.userName,
            roleLabel,
            place: branchName ?? regionName ?? "الإدارة العامة",
            usedRows,
          }),
        ),
      };
    });
  }

  #decide(actor: Actor, id: number, run: (tx: Tx, row: FileRow) => Promise<void>): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const [seen] = await tx
        .select({ id: exportFiles.id })
        .from(exportFiles)
        .where(and(eq(exportFiles.id, id), exportFilesInScope(actor)));
      if (!seen) throw notFound("الطلب");
      const row = await lock(tx, id);
      if (row.userId === actor.id) throw forbidden("لا توافق على تنزيلك. يوافق عليه مديرك");
      if (RANK[actor.scope] < RANK[row.approverScope])
        throw forbidden("هذا الطلب يوافق عليه من فوقك");
      if (row.state !== "asked")
        throw new AppError(409, "already_decided", "لم يعد ينتظر الموافقة");
      await run(tx, row);
    });
  }
}

const isBelow = (actor: Actor): SQL =>
  sql`${exportFiles.approverScope} = any (${sql.param(
    (Object.keys(RANK) as Scope[]).filter((scope) => RANK[scope] < RANK[actor.scope]),
  )}::text[])`;

/** ما خرج لصاحبه في اليوم نفسه قبل هذا الملف، حتى يعرف المدير لماذا وصله الطلب */
const usedBefore = sql<number>`(
  select coalesce(sum(o.rows), 0)::int from export_files o
  where o.user_id = "export_files"."user_id" and o.id < "export_files"."id"
    and o.is_counted and o.state in ('done', 'preparing', 'ready', 'expired')
    and o.created_at >= date_trunc('day', "export_files"."created_at", 'Asia/Baghdad'))`;

const mineById = async (tx: Tx, actor: Actor, id: number): Promise<FileRow> => {
  const [row] = await tx
    .select()
    .from(exportFiles)
    .where(and(eq(exportFiles.id, id), eq(exportFiles.userId, actor.id)));
  if (!row) throw notFound("الملف");
  return row;
};
const lock = (tx: Tx, id: number): Promise<FileRow> =>
  elevated(tx, async () =>
    onlyRow(await tx.select().from(exportFiles).where(eq(exportFiles.id, id)).for("update")),
  );
const save = (tx: Tx, id: number, values: Partial<typeof exportFiles.$inferInsert>) =>
  elevated(tx, () => tx.update(exportFiles).set(values).where(eq(exportFiles.id, id)));
const decidedBy = (actor: Actor) => ({
  decidedBy: actor.id,
  decidedByName: actor.fullName,
  decidedAt: new Date(),
});

const toFile = (row: FileRow): ExportFile => ({
  id: row.id,
  title: row.title,
  filters: row.filters,
  format: row.format,
  state: row.state,
  rows: row.rows,
  hasPhones: row.hasPhones,
  reason: row.reason,
  answer: row.answer,
  approver: row.approverScope,
  createdAt: row.createdAt.toISOString(),
  expiresAt: row.expiresAt?.toISOString() ?? null,
});

const log = (
  tx: Tx,
  actor: Actor,
  meta: RequestMeta,
  action: "export.asked" | "export.approved" | "export.refused",
  row: FileRow,
  note: string | null = null,
) =>
  writeAudit(tx, meta, {
    actor,
    action,
    entity: { id: row.id, label: `${row.title}، ${row.userName}` },
    regionId: row.regionId,
    branchId: row.branchId,
    after: { rows: row.rows, filters: row.filters, ...(note ? { note } : {}) },
  });
