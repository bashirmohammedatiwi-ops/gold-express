/** سطر لكل تنزيل: ما خرج فوراً، وما ينتظر التجهيز، وما تجاوز حد اليوم */
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../db/client.ts";
import { exportFiles, issuedDocuments } from "../db/schema/index.ts";
import type { Actor, RequestMeta } from "../lib/actor.ts";
import { writeAudit } from "../lib/audit.ts";
import {
  type Content,
  countRows,
  type Definition,
  type Description,
  describe,
  documentOf,
  type ExportFormat,
  FORMATS,
} from "./definition.ts";
import type { ExportRequest } from "./exporter.ts";
import { approverScopeOf, assertFewPreparing, judge, lockUser } from "./limits.ts";

/** يحسب الملف على صاحبه قبل رسمه. إذا تجاوز الحد لا يخرج، ويستطيع طلب الموافقة */
export function recordDirect<Query extends z.ZodType>(
  db: Db,
  actor: Actor,
  wanted: ExportRequest<Query>,
  content: Content,
  at: Date,
  meta: RequestMeta,
) {
  return db.asActor(actor, async (tx) => {
    const { definition, query } = wanted;
    const description = await describe(tx, definition, actor, query);
    const rows = countRows(content);
    const file = rowOf(actor, wanted, content.title, description);
    await lockUser(tx, actor.id);
    const { allowed, isNotable } = await judge(tx, actor, {
      rows,
      isCounted: file.isCounted,
      hasPhones: file.hasPhones,
    });
    const state = allowed ? "done" : "over_limit";
    const id = await insert(tx, { ...file, rows, isNotable, state });
    if (!allowed) return { fileId: id, state: "over_limit" as const };
    const stamp = await stampOf(tx, definition, query, content);
    await logDownload(tx, actor, meta, { ...file, rows });
    return { id, ...documentOf(content, description, { fullName: actor.fullName, at, stamp }) };
  });
}

/** أطول مما يخرج في الجواب. عدد أسطره يُعرف عند التجهيز، فيُفحص الحد حينها */
export function recordLong<Query extends z.ZodType>(
  db: Db,
  actor: Actor,
  wanted: ExportRequest<Query>,
  title: string,
) {
  return db.asActor(actor, async (tx) => {
    const description = await describe(tx, wanted.definition, actor, wanted.query);
    await lockUser(tx, actor.id);
    await assertFewPreparing(tx, actor.id);
    const file = rowOf(actor, wanted, title, description);
    const fileId = await insert(tx, { ...file, state: "preparing" });
    return { fileId, state: "preparing" as const };
  });
}

const insert = (tx: Tx, values: typeof exportFiles.$inferInsert): Promise<number> =>
  elevated(tx, async () => {
    const [row] = await tx.insert(exportFiles).values(values).returning({ id: exportFiles.id });
    return onlyRow(row ? [row] : []).id;
  });

const rowOf = <Query extends z.ZodType>(
  actor: Actor,
  { definition, query, format, phonesFor }: ExportRequest<Query>,
  title: string,
  { filters }: Description,
) => ({
  userId: actor.id,
  userName: actor.fullName,
  regionId: actor.regionId,
  branchId: actor.branchId,
  name: definition.name,
  query: query as Record<string, unknown>,
  format,
  title,
  filters,
  isCounted: definition.kind === "customers",
  hasPhones: phonesFor !== null,
  reason: phonesFor,
  approverScope: approverScopeOf(actor, phonesFor !== null),
});

/** «نسخة» لما خرج من قبل. المسودة لا تُحسب، لأن المستند لم يصدر بعد */
export async function stampOf<Query extends z.ZodType>(
  tx: Tx,
  { name, kind }: Definition<Query>,
  query: z.output<Query>,
  { stamp }: Content,
): Promise<string | null> {
  if (stamp || kind !== "document") return stamp ?? null;
  const [first] = await elevated(tx, () =>
    tx
      .insert(issuedDocuments)
      .values({ name, key: JSON.stringify(query) })
      .onConflictDoNothing()
      .returning(),
  );
  return first ? null : "نسخة";
}

interface Downloaded {
  name: string;
  title: string;
  format: ExportFormat;
  rows: number | null;
  filters: string;
  reason: string | null;
}
/** كل خروج لملف من النظام، ولو فُتح الملف نفسه مرتين */
export const logDownload = (tx: Tx, actor: Actor, meta: RequestMeta, file: Downloaded) =>
  writeAudit(tx, meta, {
    actor,
    action: "export.downloaded",
    entity: { id: file.name, label: file.title },
    regionId: actor.regionId,
    branchId: actor.branchId,
    after: {
      format: FORMATS[file.format].label,
      rows: file.rows,
      filters: file.filters,
      ...(file.reason === null ? {} : { phonesFor: file.reason }),
    },
  });
