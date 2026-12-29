/** أي شحنة يقصدها كل سطر من كشفها، وماذا تعني كلمته */
import {
  type Elsewhere,
  meaningOfWord,
  normalizeCode,
  type SideState,
  sideOf,
} from "@dahab/shared";
import { eq, sql } from "drizzle-orm";
import type { Tx } from "../../../db/client.ts";
import { carrierStatuses } from "../../../db/schema/index.ts";
import { invalidField } from "../../../lib/errors.ts";
import { chunksOf } from "./our-side.ts";

export type Found = { parcelId: number } | { elsewhere: Elsewhere | null };
interface Named {
  number: string;
  theirNumber: string | null;
}
interface Candidate extends Record<string, unknown> {
  id: number;
  status: "listed" | "given" | "held" | "ended" | "removed";
  number: string;
  their_number: string | null;
  is_part: boolean;
}

const codesOf = ({ number, theirNumber }: Named): string[] => [
  normalizeCode(number),
  ...(theirNumber === null ? [] : [normalizeCode(theirNumber)]),
];

/** رقمنا أو رقمها، بأيهما كتبت. التي سلّمناها تغلب ما بقي في القائمة أو أُخرج منها */
export async function finder(
  tx: Tx,
  carrierId: number,
  lines: readonly Named[],
): Promise<(line: Named) => Found> {
  const codes = [...new Set(lines.flatMap(codesOf))];
  const byCode = new Map<string, Candidate>();
  const others = new Map<string, Omit<Elsewhere, "here">>();
  for (const chunk of chunksOf(codes)) {
    const wanted = sql`any (${sql.param(chunk)}::text[])`;
    const { rows } = await tx.execute<Candidate>(sql`
      select p.id, p.status, s.number, p.number as their_number, s.split_from_id is not null as is_part
      from shipments s join carrier_parcels p on p.shipment_id = s.id
      where s.number = ${wanted} and p.carrier_id = ${carrierId}
      union
      select p.id, p.status, s.number, p.number, s.split_from_id is not null
      from carrier_parcels p join shipments s on s.id = p.shipment_id
      where p.carrier_id = ${carrierId} and p.number = ${wanted}`);
    // من الأضعف إلى الأقوى، فيبقى الأقوى. ورقمنا يغلب رقمها، وما رجع من تسليم سطره مع أصله
    const ranked = rows.toSorted((a, b) => weightOf(a) - weightOf(b) || a.id - b.id);
    for (const row of ranked) {
      if (row.their_number !== null && !row.is_part) byCode.set(row.their_number, row);
    }
    for (const row of ranked) byCode.set(row.number, row);
    const { rows: rest } = await tx.execute<{
      number: string;
      is_theirs: boolean;
      is_with_other: boolean;
    }>(sql`
      select s.number, s.merchant_id = ${carrierId} as is_theirs,
        exists (select 1 from carrier_parcels p where p.shipment_id = s.id
          and p.carrier_id <> ${carrierId} and p.status in ('given', 'held', 'ended')) as is_with_other
      from shipments s where s.number = ${wanted}`);
    for (const { number, is_theirs: isTheirs, is_with_other: isWithOther } of rest) {
      others.set(number, { isTheirs, isWithOther });
    }
  }
  return (line) => {
    const [parcel] = codesOf(line).flatMap((code) => byCode.get(code) ?? []);
    if (parcel && weightOf(parcel) === GIVEN) return { parcelId: parcel.id };
    const [other] = codesOf(line).flatMap((code) => others.get(code) ?? []);
    const here = parcel?.status === "listed" || parcel?.status === "removed" ? parcel.status : null;
    if (!other && here === null) return { elsewhere: null };
    return { elsewhere: { isTheirs: false, isWithOther: false, ...other, here } };
  };
}

const GIVEN = 2;
const weightOf = ({ status }: Candidate): number =>
  status === "removed" ? 0 : status === "listed" ? 1 : GIVEN;

/** لا نظام له حالات أكثر منها، فهو عمود آخر */
const MOST_WORDS = 60;

/** معنى كل كلمة: ما حدده موظف لهذه الشركة، ثم الشائع. وما لا يُعرف يظهر في معاني حالاتها */
export async function wordReader(
  tx: Tx,
  carrierId: number,
  words: readonly (string | null)[],
): Promise<(word: string | null) => SideState | "unknown" | null> {
  const known = new Map(
    (await tx.select().from(carrierStatuses).where(eq(carrierStatuses.carrierId, carrierId))).map(
      ({ code, meaning }) => [code, meaning],
    ),
  );
  const read = (word: string | null) => {
    if (word === null) return null;
    const meaning = known.get(word) ?? meaningOfWord(word);
    if (meaning === null) return "unknown";
    return meaning === "ignored" ? null : sideOf(meaning);
  };
  const unknown = [...new Set(words)].flatMap((code) =>
    code !== null && read(code) === "unknown" ? [{ carrierId, code }] : [],
  );
  if (unknown.length > MOST_WORDS) {
    const why = `فيه ${unknown.length} حالة مختلفة لا نعرفها. تأكد أن عمود الحالة هو الصحيح`;
    throw invalidField("file", why);
  }
  if (unknown.length > 0) {
    await tx.insert(carrierStatuses).values(unknown).onConflictDoNothing();
  }
  return read;
}
