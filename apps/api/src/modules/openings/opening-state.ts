/** أين وصلت الدفعة: مجاميعها، والغائب، ومن تتصل بهم الإدارة، وما بقي قبل الموافقة. يُقرأ بصلاحية النظام */
import {
  counted,
  isTooManyMissing,
  OPENING_NEEDED_FILES,
  type OpeningCheckCode,
  officeGaps,
} from "@dahab/shared";
import { asc, eq, sql } from "drizzle-orm";
import { onlyRow, type Tx } from "../../db/client.ts";
import { openingCounts, openingDebts, openingFiles } from "../../db/schema/index.ts";
import type { OpeningRecord } from "./opening-rows.ts";

/** عدد من تتصل بهم الإدارة من كل نوع، وما فوقه تتصل بصاحبه إذا لا سجل عندها */
const SAMPLE = { largest: 10, random: 10, large: 500_000 } as const;

export type OpeningState = Awaited<ReturnType<typeof readState>>;

export async function readState(tx: Tx, opening: OpeningRecord) {
  const { id } = opening;
  const files = await tx
    .select({
      kind: openingFiles.kind,
      name: openingFiles.name,
      uploadedBy: openingFiles.uploadedBy,
      uploadedByName: openingFiles.uploadedByName,
      uploadedAt: openingFiles.uploadedAt,
      ...rowCounts(),
    })
    .from(openingFiles)
    .where(eq(openingFiles.openingId, id))
    .orderBy(asc(openingFiles.uploadedAt));
  const counts = await tx
    .select()
    .from(openingCounts)
    .where(eq(openingCounts.openingId, id))
    .orderBy(asc(openingCounts.userName));
  const debts = await tx
    .select()
    .from(openingDebts)
    .where(eq(openingDebts.openingId, id))
    .orderBy(asc(openingDebts.id));
  const sums = await sumsOf(tx, id);
  const calls = await callsOf(tx, opening);
  return { opening, files, counts, debts, calls, ...sums, gaps: gapsOf(opening, sums) };
}

/** اسم الجدول الخارجي مكتوب، لأن الجدولين فيهما العمودان نفسهما */
const rowCounts = () => {
  const rows = sql`from opening_rows r
    where r.opening_id = opening_files.opening_id and r.kind = opening_files.kind`;
  return {
    rows: sql<number>`(select count(*) ${rows})`.mapWith(Number),
    refused: sql<number>`(select count(*) ${rows} and r.problem is not null)`.mapWith(Number),
  };
};

/** ما في الطريق له كشف رحلته، فلا يُمسح ليلتها ولا يُحسب غائباً */
const IS_ON_ROAD = sql`r.fields -> 'place' ->> 'at' = 'road'`;
export const IS_SCANNED = sql`exists (select 1 from opening_scans s
  where s.opening_id = r.opening_id and s.code = r.old_number)`;
export const IS_ABSENT = sql`r.kind = 'shipments' and r.fields is not null
  and not ${IS_ON_ROAD} and not ${IS_SCANNED}`;

async function sumsOf(tx: Tx, id: number) {
  const { rows } = await tx.execute<Record<string, string>>(sql`
    select
      coalesce(sum((r.fields ->> 'net')::bigint) filter (where r.kind = 'dues'), 0) as signed,
      coalesce(sum((r.fields ->> 'net')::bigint) filter (where r.kind = 'disputes'), 0) as disputed,
      count(*) filter (where r.kind = 'shipments') as "inFile",
      count(*) filter (where r.kind = 'shipments' and ${IS_SCANNED}) as scanned,
      count(*) filter (where ${IS_ABSENT}) as missing,
      (select count(*) from opening_scans s
        where s.opening_id = ${id} and s.result <> 'in_file') as isolated,
      count(distinct r.old_merchant) filter (where r.kind = 'merchants' and not exists (
        select 1 from merchants m where m.old_number = r.old_merchant)) as "newMerchants",
      (select coalesce(sum(booked - commission), 0) from opening_counts
        where opening_id = ${id}) as booked,
      (select coalesce(sum(amount), 0) from opening_debts where opening_id = ${id}) as debts
    from (select *, fields ->> 'oldNumber' as old_merchant from opening_rows
      where opening_id = ${id}) r`);
  const row = onlyRow(rows);
  const read = (key: string) => Number(row[key]);
  return {
    signed: read("signed"),
    disputed: read("disputed"),
    booked: read("booked"),
    debtSum: read("debts"),
    newMerchants: read("newMerchants"),
    scans: {
      inFile: read("inFile"),
      scanned: read("scanned"),
      missing: read("missing"),
      isolated: read("isolated"),
    },
  };
}

type Sums = Awaited<ReturnType<typeof sumsOf>>;

/** ما يُكتب في «أرصدة افتتاحية»: يزيد بما عندنا، وينقص بما علينا */
export const balanceOf = ({
  signed,
  booked,
  debtSum,
}: Pick<Sums, "signed" | "booked" | "debtSum">) => booked + debtSum - signed;

function gapsOf({ officeMerchants, officeHeld }: OpeningRecord, sums: Sums) {
  if (officeMerchants === null || officeHeld === null) return [];
  return officeGaps(
    {
      merchants: sums.signed + sums.disputed,
      opening: balanceOf(sums),
      debts: sums.debtSum,
    },
    { merchants: officeMerchants, held: officeHeld },
  );
}

export interface SampleCall {
  merchantId: number;
  name: string;
  amount: number;
  isLargest: boolean;
  result: "confirmed" | "denied" | "no_answer" | "no_phone" | null;
  note: string | null;
  calledBy: string | null;
  calledByName: string | null;
}

/** أكبر الأرصدة، وعشرة لا يعرف الفرع من هم. ومن لا سجل لهم عند الإدارة تتصل بكل كبير منهم */
async function callsOf(tx: Tx, opening: OpeningRecord): Promise<SampleCall[]> {
  const { rows } = await tx.execute<Omit<SampleCall, "amount"> & { amount: string }>(sql`
    with owed as (
      select m.id, m.name, sum((r.fields ->> 'net')::bigint) as amount
      from opening_rows r join merchants m on m.old_number = r.fields ->> 'merchant'
      where r.opening_id = ${opening.id} and r.kind = 'dues'
      group by m.id
    ), ranked as (
      select *, row_number() over (order by amount desc, id) as place from owed
    ), chosen as (
      select *, place <= ${SAMPLE.largest}
        or (${!opening.hasOwnRecords} and amount > ${SAMPLE.large}) as is_largest
      from ranked
    ), sampled as (
      select *, row_number() over (partition by is_largest
        order by md5(${opening.sampleSeed}::text || id)) as turn
      from chosen
    )
    select s.id as "merchantId", s.name, s.amount, s.is_largest as "isLargest", c.result, c.note,
      c.called_by as "calledBy", c.called_by_name as "calledByName"
    from sampled s left join opening_calls c
      on c.opening_id = ${opening.id} and c.merchant_id = s.id and c.amount = s.amount
    where s.is_largest or s.turn <= ${SAMPLE.random}
    order by s.is_largest desc, s.amount desc, s.id`);
  return rows.map((row) => ({ ...row, amount: Number(row.amount) }));
}

const FINE = { isOk: true, detail: null };
const wrong = (detail: string) => ({ isOk: false, detail });

/** أسطر ما قبل الموافقة. كلها يجب أن تصح، والتفصيل يقول ما بقي */
export function checksOf(state: OpeningState) {
  const { opening, files, counts, scans, gaps, calls } = state;
  const isUploaded = OPENING_NEEDED_FILES.every((kind) => files.some((file) => file.kind === kind));
  const refused = files.reduce((sum, file) => sum + file.refused, 0);
  const uncounted = counts.filter(
    (c) => !c.isCourier && (c.witnessId === null || c.booked === null),
  );
  const unexplained = gaps.filter(({ code }) => !opening.gapReasons[code]);
  const uncalled = calls.filter(({ result }) => result === null);
  const isStopped =
    isTooManyMissing(scans.missing, scans.inFile) && opening.missingDecision === null;
  const checks: Record<OpeningCheckCode, { isOk: boolean; detail: string | null }> = {
    files: !isUploaded
      ? wrong("ارفع ملف التجار، والشحنات المفتوحة، وما للتاجر وما عليه")
      : refused > 0
        ? wrong(`المرفوض: ${counted(refused, "line")}`)
        : FINE,
    merchants: state.newMerchants > 0 ? wrong(`${state.newMerchants} بلا حساب`) : FINE,
    scanned: isStopped
      ? wrong(`لم تُمسح ${counted(scans.missing, "shipment")}. الإدارة تقرر أن يكمل النقل أو يتأجل`)
      : { isOk: true, detail: scans.missing > 0 ? `${scans.missing} تُفتح لها قضية فقدان` : null },
    counted:
      counts.every(({ isCourier }) => isCourier) || uncounted.length > 0
        ? wrong(uncounted.map(({ userName }) => userName).join("، ") || "لم يُعدّ صندوق بعد")
        : FINE,
    figures:
      opening.figuresBy === null
        ? wrong("لم تدخل الإدارة أرقامها")
        : unexplained.length > 0
          ? wrong(`${counted(unexplained.length, "gap")} بلا سبب ووثيقة`)
          : FINE,
    calls: uncalled.length > 0 ? wrong(`بقي ${counted(uncalled.length, "call")}`) : FINE,
    signed: opening.signedBy === null ? wrong("يؤكد أن لا نقد في الطريق، ثم يوقّع") : FINE,
  };
  return checks;
}
export const isTooMany = ({ scans }: OpeningState) => isTooManyMissing(scans.missing, scans.inFile);
