/** دفعة النقل نفسها: من يراها، وقفلها قبل تغييرها، وما يمحوه التغيير */
import { and, eq, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { branches, merchantDues, openingFiles, openings } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import { inBranches } from "../../lib/scope.ts";
import type { OpeningRecord } from "./opening-rows.ts";

/** الرقم القديم فريد في كل الدفعات، فلا تُفحص اثنتان معاً */
export const oneAtATime = (tx: Tx) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtext('openings'))`);

export async function openingFor(tx: Tx, actor: Actor, id: number): Promise<OpeningRecord> {
  const [row] = await tx
    .select()
    .from(openings)
    .where(and(eq(openings.id, id), inBranches(actor, openings.branchId)));
  if (!row) throw notFound("النقل");
  return row;
}

/** يقفلها لمن يراها. ما وافقت عليه الإدارة أو أُلغي لا يتغير */
export async function lockDraft(tx: Tx, actor: Actor, id: number): Promise<OpeningRecord> {
  await openingFor(tx, actor, id);
  const row = await lockOpening(tx, id);
  if (row.status !== "draft" && row.status !== "signed") {
    throw new AppError(409, "opening_ended", "انتهت هذه الدفعة، فلا تتغير");
  }
  return row;
}

export const lockOpening = async (tx: Tx, id: number): Promise<OpeningRecord> =>
  onlyRow(
    await elevated(tx, () => tx.select().from(openings).where(eq(openings.id, id)).for("update")),
  );

type Values = Partial<typeof openings.$inferInsert>;
export const saveOpening = (tx: Tx, id: number, values: Values) =>
  elevated(tx, () => tx.update(openings).set(values).where(eq(openings.id, id)));

/** توقيع المدير وأسباب الفروق على أرقام بعينها، فلا تبقى بعد أن تتغير */
export const UNSIGNED = {
  status: "draft",
  signedBy: null,
  signedByName: null,
  signedAt: null,
  gapReasons: {},
} as const satisfies Values;

export const uploadersOf = async (tx: Tx, id: number): Promise<string[]> =>
  (
    await tx
      .select({ by: openingFiles.uploadedBy })
      .from(openingFiles)
      .where(eq(openingFiles.openingId, id))
  ).map(({ by }) => by);

/** من أدخل رقماً من أرقام المطابقة: الذمم والمقبوض، ودفتر الصناديق، وديون الموظفين، والاتصالات */
export async function matchersOf(tx: Tx, { id, figuresBy }: OpeningRecord): Promise<string[]> {
  const { rows } = await elevated(tx, () =>
    tx.execute<{ by: string }>(sql`
      select booked_by as by from opening_counts where opening_id = ${id} and booked_by is not null
      union select added_by from opening_debts where opening_id = ${id}
      union select called_by from opening_calls where opening_id = ${id}`),
  );
  return [...rows.map(({ by }) => by), ...(figuresBy === null ? [] : [figuresBy])];
}

/** دفعة وافقت عليها الإدارة: متى دخلت، وكيف كان فرعها قبلها */
export type Approved = OpeningRecord & {
  approvedAt: Date;
  stageBefore: NonNullable<OpeningRecord["stageBefore"]>;
};
/** سطور الدفعة تحمل فرعها ووقت دخولها نفسه */
export const isDueOf = ({ branchId, approvedAt }: Approved) =>
  and(
    eq(merchantDues.kind, "opening"),
    eq(merchantDues.branchId, branchId),
    eq(merchantDues.cashAt, approvedAt),
  );
/** برقمها ولحظتها لا بنوع القيد: زيادة الصندوق قيد من نوع آخر */
export const isEntryOf = ({ id, branchId, approvedAt }: Approved) =>
  sql`e.branch_id = ${branchId} and e.document_id = ${id} and e.at = ${approvedAt.toISOString()}`;

/** الدفعة تُعرف باسم فرعها، في السجل وفي رؤوس ملفاتها */
export async function labelOf(tx: Tx, { id, branchId }: Pick<OpeningRecord, "id" | "branchId">) {
  const [branch] = await tx
    .select({ name: branches.name })
    .from(branches)
    .where(eq(branches.id, branchId));
  return { id, label: branch?.name ?? "" };
}
