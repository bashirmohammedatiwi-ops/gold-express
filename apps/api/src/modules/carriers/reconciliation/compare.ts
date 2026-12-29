/**
 * المطابقة نفسها: كل سطر من كشفها بما عندنا، ثم ما ننتظره فيه ولم نجده. تُعاد متى شاء من يتابع،
 * فما صُحّح بعدها يصير متطابقاً، وما كتبه على كل فرق يبقى.
 */
import {
  differencesIn,
  missingHereReason,
  missingThereReason,
  type ReconcileField,
  type ReconcileOutcome,
  type ReconcileReason,
  type SideState,
} from "@dahab/shared";
import { and, asc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { onlyRow, type Tx } from "../../../db/client.ts";
import { carrierReconciliationRows, carrierReconciliations } from "../../../db/schema/index.ts";
import { chunksOf, expectedIn, type OurParcel, sidesOf } from "./our-side.ts";
import { type Found, finder, wordReader } from "./their-side.ts";

export type ReconciliationRow = typeof carrierReconciliations.$inferSelect;
type Row = typeof carrierReconciliationRows.$inferSelect;

/** ما يُحسب مع كل مطابقة. ما قالته الشركة وما كتبه الناس ليس منه */
interface Compared {
  number: string;
  theirNumber: string | null;
  parcelId: number | null;
  isOurs: boolean;
  ourState: SideState | null;
  ourCash: number | null;
  ourFee: number | null;
  ourDay: string | null;
  outcome: ReconcileOutcome;
  differs: ReconcileField[];
  reasons: ReconcileReason[];
}
const NOT_OURS = {
  ...{ parcelId: null, isOurs: false, differs: [] },
  ...{ ourState: null, ourCash: null, ourFee: null, ourDay: null },
} as const;

/** القفل يجعل من يضغط ثانياً ينتظر الأول، فلا يكتب اثنان نتيجتين */
export async function compareNow(tx: Tx, id: number): Promise<ReconciliationRow> {
  const found = onlyRow(
    await tx
      .select()
      .from(carrierReconciliations)
      .where(eq(carrierReconciliations.id, id))
      .for("update"),
  );
  const { carrierId, fromDay: from, toDay: to, covers } = found;
  const said = await tx
    .select()
    .from(carrierReconciliationRows)
    .where(
      and(
        eq(carrierReconciliationRows.reconciliationId, id),
        isNotNull(carrierReconciliationRows.line),
      ),
    )
    .orderBy(asc(carrierReconciliationRows.line), asc(carrierReconciliationRows.id));
  const find = await finder(tx, carrierId, said);
  const read = await wordReader(
    tx,
    carrierId,
    said.map(({ saidState }) => saidState),
  );
  const places = said.map((row) => ({ row, found: find(row) }));
  const named = new Set(places.flatMap(({ found: at }) => ("parcelId" in at ? at.parcelId : [])));
  const expected = await expectedIn(tx, carrierId, { from, to, covers });
  const missing = expected.filter((parcelId) => !named.has(parcelId));
  const sides = new Map(
    (await sidesOf(tx, carrierId, [...named, ...missing], { to })).map((one) => [
      one.parcelId,
      one,
    ]),
  );

  const seen = new Set<string>();
  const compared = places.map(({ row, found: at }) => ({
    id: row.id,
    ...compareLine(row, at, { sides, read, seen }),
  }));
  await saveCompared(tx, compared);
  const absent = missing.flatMap((parcelId) => sides.get(parcelId) ?? []);
  await saveAbsent(tx, found, absent);
  return saveTotals(tx, id, said, read);
}

interface Known {
  sides: ReadonlyMap<number, OurParcel>;
  read: (word: string | null) => SideState | "unknown" | null;
  /** ما مر من أسطر الكشف */
  seen: Set<string>;
}
function compareLine(row: Row, found: Found, { sides, read, seen }: Known): Compared {
  const key = "parcelId" in found ? `parcel ${found.parcelId}` : row.number;
  const written = { number: row.number, theirNumber: row.theirNumber };
  const isAgain = seen.has(key);
  seen.add(key);
  if (isAgain) {
    const isOurs = "parcelId" in found || found.elsewhere !== null;
    return { ...NOT_OURS, ...written, isOurs, outcome: "missing_here", reasons: ["repeated"] };
  }
  if (!("parcelId" in found)) {
    const { elsewhere } = found;
    const reasons = [missingHereReason(elsewhere)];
    return {
      ...NOT_OURS,
      ...written,
      isOurs: elsewhere !== null,
      outcome: "missing_here",
      reasons,
    };
  }
  const ours = sides.get(found.parcelId);
  if (!ours) throw new Error(`parcel ${found.parcelId} was found and not read`);
  const differences = differencesIn(ours, {
    ...{ state: read(row.saidState), cash: row.saidCash, fee: row.saidFee },
  });
  const other = row.number === ours.number ? null : row.number;
  return {
    ...asSaved(ours),
    theirNumber: row.theirNumber ?? other ?? ours.theirNumber,
    outcome: differences.length > 0 ? "different" : "matched",
    differs: differences.map(({ field }) => field),
    reasons: differences.map(({ reason }) => reason),
  };
}

const asSaved = ({ parcelId, number, theirNumber, state, cash, fee, day }: OurParcel) => ({
  ...{ parcelId, isOurs: true, number, theirNumber },
  ...{ ourState: state, ourCash: cash, ourFee: fee, ourDay: day },
});

async function saveCompared(tx: Tx, rows: ({ id: number } & Compared)[]): Promise<void> {
  for (const chunk of chunksOf(rows)) {
    const values = chunk.map(({ differs, reasons, ...row }) => ({
      ...row,
      ...{ differs: differs.join(), reasons: reasons.join() },
    }));
    await tx.execute(sql`
      update carrier_reconciliation_rows r set number = v.number, their_number = v."theirNumber",
        parcel_id = v."parcelId", is_ours = v."isOurs",
        our_state = v."ourState", our_cash = v."ourCash", our_fee = v."ourFee",
        our_day = v."ourDay", outcome = v.outcome,
        differs = string_to_array(v.differs, ','), reasons = string_to_array(v.reasons, ',')
      from jsonb_to_recordset(${JSON.stringify(values)}::jsonb) as v (id integer,
        number text, "theirNumber" text, "parcelId" integer, "isOurs" boolean, "ourState" text, "ourCash" bigint,
        "ourFee" bigint, "ourDay" date, outcome text, differs text, reasons text)
      where r.id = v.id`);
  }
}

/** ما عندنا ولا يذكره كشفها. ما كان غائباً ثم صُحّح عندنا يصير متطابقاً، ولا يُحذف ما كُتب عليه */
async function saveAbsent(
  tx: Tx,
  { id, carrierId, fromDay, toDay }: ReconciliationRow,
  absent: readonly OurParcel[],
): Promise<void> {
  const rows = carrierReconciliationRows;
  const isAbsent = and(eq(rows.reconciliationId, id), isNull(rows.line));
  const still = absent.map(({ parcelId }) => parcelId);
  await tx
    .update(rows)
    .set({ outcome: "matched", differs: [], reasons: [] })
    .where(and(isAbsent, sql`${rows.parcelId} <> all (${sql.param(still)}::int[])`));
  for (const chunk of chunksOf(absent)) {
    await tx
      .insert(rows)
      .values(
        chunk.map((ours) => ({
          ...{ reconciliationId: id, carrierId, line: null, ...asSaved(ours) },
          ...{ outcome: "missing_there" as const, differs: [] },
          reasons: [missingThereReason(ours, ours.day === fromDay || ours.day === toDay)],
        })),
      )
      .onConflictDoUpdate({
        target: [rows.reconciliationId, rows.parcelId],
        targetWhere: sql`line is null`,
        set: {
          outcome: sql`excluded.outcome`,
          ourState: sql`excluded.our_state`,
          ourCash: sql`excluded.our_cash`,
          ourFee: sql`excluded.our_fee`,
          ourDay: sql`excluded.our_day`,
          reasons: sql`excluded.reasons`,
        },
      });
  }
}

/** مبلغ ما رجع ليس مقبوضاً، ولو كُتب في عموده */
async function saveTotals(
  tx: Tx,
  id: number,
  said: readonly Row[],
  read: Known["read"],
): Promise<ReconciliationRow> {
  const isPaid = ({ saidState }: Row) => [null, "delivered"].includes(read(saidState));
  const sum = (amounts: (number | null)[]) => amounts.reduce<number>((a, b) => a + (b ?? 0), 0);
  const rows = carrierReconciliationRows;
  const counted = (outcome: ReconcileOutcome) =>
    sql<number>`(count(*) filter (where ${rows.outcome} = ${outcome}))::int`;
  const ours = onlyRow(
    await tx
      .select({
        matched: counted("matched"),
        different: counted("different"),
        missingHere: counted("missing_here"),
        missingThere: counted("missing_there"),
        ourCash: sql<number>`coalesce(sum(${rows.ourCash}), 0)`.mapWith(Number),
        ourFee: sql<number>`coalesce(sum(${rows.ourFee}), 0)`.mapWith(Number),
      })
      .from(rows)
      .where(eq(rows.reconciliationId, id)),
  );
  return onlyRow(
    await tx
      .update(carrierReconciliations)
      .set({
        ...{ ...ours, comparedAt: sql`now()` },
        theirCash: sum(said.filter(isPaid).map(({ saidCash }) => saidCash)),
        theirFee: sum(said.map(({ saidFee }) => saidFee)),
      })
      .where(eq(carrierReconciliations.id, id))
      .returning(),
  );
}
