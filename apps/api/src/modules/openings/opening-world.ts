/** ما يحتاجه فحص ملفات النقل من خارج الدفعة: أرقام استعملها غيرها، ومن يحمل الشحنات */
import { normalizeIraqiMobile, type OpeningPerson, placeKey } from "@dahab/shared";
import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import {
  branches,
  merchantDues,
  openingRows,
  openings,
  shipments,
  users,
} from "../../db/schema/index.ts";
import { holdersOf } from "../../lib/roles.ts";

/** الأرقام المستعملة من هذه، وأين. الدفعة نفسها لا تُحسب، ولا ما أُلغي */
export async function takenNumbers(
  tx: Tx,
  openingId: number,
  numbers: readonly string[],
): Promise<Map<string, string>> {
  const asked = sql.param([...new Set(numbers)]);
  const files = await tx
    .select({ number: openingRows.oldNumber, branch: branches.name })
    .from(openingRows)
    .innerJoin(openings, eq(openings.id, openingRows.openingId))
    .innerJoin(branches, eq(branches.id, openings.branchId))
    .where(
      and(
        sql`${openingRows.oldNumber} = any(${asked}::text[])`,
        ne(openings.id, openingId),
        inArray(openings.status, ["draft", "signed"]),
      ),
    );
  const moved = await tx
    .select({ number: shipments.oldNumber, ours: shipments.number })
    .from(shipments)
    .where(
      and(sql`${shipments.oldNumber} = any(${asked}::text[])`, ne(shipments.status, "cancelled")),
    );
  const owed = await tx
    .select({ number: merchantDues.oldNumber })
    .from(merchantDues)
    .where(
      and(sql`${merchantDues.oldNumber} = any(${asked}::text[])`, isNull(merchantDues.voidAt)),
    );
  return new Map([
    ...owed.map(({ number }) => [number ?? "", "في رصيد تاجر منقول"] as const),
    ...moved.map(({ number, ours }) => [number ?? "", `للشحنة ${ours}`] as const),
    ...files.map(({ number, branch }) => [number ?? "", `في ملف فرع ${branch}`] as const),
  ]);
}

export interface Carrier {
  id: string;
  fullName: string;
  phone: string;
}
export const carriersIn = (tx: Tx, branchId: number): Promise<Carrier[]> =>
  tx
    .select({ id: users.id, fullName: users.fullName, phone: users.phone })
    .from(users)
    .where(
      and(eq(users.branchId, branchId), eq(users.isActive, true), holdersOf("shipments.carry")),
    );

export const staffOf = (tx: Tx, branchId: number): Promise<OpeningPerson[]> =>
  tx
    .select({
      ...{ id: users.id, name: users.fullName },
      isCourier: sql<boolean>`${holdersOf("shipments.carry")}`,
    })
    .from(users)
    .where(eq(users.branchId, branchId))
    .orderBy(users.fullName);

/** مندوبو الفرع بالاسم كما كُتب، أو بالهاتف إذا تشابهت الأسماء */
export async function carriersOf(
  tx: Tx,
  branchId: number,
): Promise<(written: string) => Carrier[]> {
  const all = await carriersIn(tx, branchId);
  return (written) => {
    const phone = normalizeIraqiMobile(written);
    return all.filter((one) =>
      phone ? one.phone === phone : placeKey(one.fullName) === placeKey(written),
    );
  };
}
