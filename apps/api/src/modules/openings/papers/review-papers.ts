/** كشف لكل تاجر من ملفات الفرع قبل النقل، ليراجعه ويقول ما فيه من خطأ قبل ليلته */
import type { OpeningDueFields } from "@dahab/shared";
import { and, count, eq, isNotNull, sql } from "drizzle-orm";
import { type Db, elevated, onlyRow, type Tx } from "../../../db/client.ts";
import { merchants, openingRows } from "../../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../../lib/actor.ts";
import { writeAudit } from "../../../lib/audit.ts";
import { AppError } from "../../../lib/errors.ts";
import { type OpeningRecord, readableRows } from "../opening-rows.ts";
import { labelOf, openingFor } from "../opening-store.ts";
import { assertReads } from "../openings.service.ts";
import type { OpeningPaper, PaperLine } from "./print-papers.ts";

export function reviewPapers(db: Db, actor: Actor, id: number, meta: RequestMeta) {
  return db.asActor(actor, async (tx) => {
    const opening = await openingFor(tx, actor, id);
    for (const kind of ["dues", "shipments"] as const) await assertReads(tx, actor, opening, kind);
    if (opening.approvedAt) {
      throw new AppError(409, "opening_ended", "انتقل الفرع. اطبع كشف كل تاجر من «الرصيد القديم»");
    }
    const entity = await labelOf(tx, opening);
    const papers = await elevated(tx, async () => {
      await assertCorrect(tx, opening);
      return readPapers(tx, opening, entity.label);
    });
    if (papers.length === 0) throw new AppError(409, "nothing", "لا أرصدة ولا شحنات لتجار الفرع");
    await writeAudit(tx, meta, {
      ...{ actor, action: "opening.papers_printed", branchId: opening.branchId, entity },
      after: { merchants: papers.length },
    });
    return { papers, branchName: entity.label };
  });
}

/** ورقة فيها سطر مرفوض أو ناقصة منه تُربك التاجر أكثر مما تنفعه */
async function assertCorrect(tx: Tx, { id }: OpeningRecord): Promise<void> {
  const { refused } = onlyRow(
    await tx
      .select({ refused: count() })
      .from(openingRows)
      .where(and(eq(openingRows.openingId, id), isNotNull(openingRows.problem))),
  );
  if (refused > 0) {
    throw new AppError(
      409,
      "files_refused",
      `صحّح الأسطر المرفوضة في الملفات أولاً، وعددها ${refused}`,
    );
  }
}

async function readPapers(
  tx: Tx,
  { id, branchId }: OpeningRecord,
  branchName: string,
): Promise<OpeningPaper[]> {
  const rows = await readableRows(tx, id);
  const dues = byMerchant(rows.dues);
  const disputes = byMerchant(rows.disputes);
  const shipments = byMerchant(rows.shipments);
  const named = [...new Set([...dues.keys(), ...disputes.keys(), ...shipments.keys()])];
  // تاجر فرع آخر كشفه من فرعه
  const known = await tx
    .select({ name: merchants.name, oldNumber: merchants.oldNumber })
    .from(merchants)
    .where(
      and(
        eq(merchants.branchId, branchId),
        sql`${merchants.oldNumber} = any(${sql.param(named)}::text[])`,
      ),
    )
    .orderBy(merchants.name);
  return known.map(({ name, oldNumber }) => {
    const of = <Fields>(files: Map<string, Fields[]>) => files.get(oldNumber ?? "") ?? [];
    const lines = of(dues).map(lineOf);
    return {
      ...{ merchantName: name, oldNumber, branchName, openedAt: null },
      balance: lines.reduce((sum, { net }) => sum + net, 0),
      ...{ lines, disputes: of(disputes).map(lineOf) },
      shipments: of(shipments).map(({ oldNumber: number, name: recipientName, cash, fee }) => ({
        ...{ oldNumber: number, recipientName, cash, fee },
      })),
    };
  });
}

const byMerchant = <Fields extends { merchant: string }>(rows: { fields: Fields }[]) =>
  Map.groupBy(
    rows.map(({ fields }) => fields),
    ({ merchant }) => merchant,
  );

export const lineOf = ({
  oldNumber,
  reason,
  day,
  cash,
  fee,
  net,
}: OpeningDueFields): PaperLine => ({
  label: oldNumber ?? reason ?? "",
  ...{ day, cash, fee, net },
});
