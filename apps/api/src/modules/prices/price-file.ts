/** أسعار قائمة واحدة، أو السعر العام، من ملف. كل سطر يمر بقواعد السعر الواحد: الحد والإشعار */
import {
  GOVERNORATES,
  type priceFileQuery,
  type priceSetBody,
  type SetupFields,
} from "@dahab/shared";
import { and, desc, eq, isNull, lte } from "drizzle-orm";
import type { z } from "zod";
import type { Tx } from "../../db/client.ts";
import { prices } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import type { Applied, SetupFiles } from "../../lib/tables/setup-file.ts";
import { zoneName } from "../areas/areas.service.ts";
import { branchesByName } from "../organization/branch-names.ts";
import { listedFee } from "./price-notice.ts";

type Row = SetupFields["prices"];
type NewPrice = z.output<typeof priceSetBody>;

const keyOf = ({ governorate, isCenter, branch }: Row) => `${governorate} ${isCenter} ${branch}`;

export function receivePrices(
  files: SetupFiles,
  actor: Actor,
  { bytes, save, ...query }: { bytes: Buffer } & z.output<typeof priceFileQuery>,
  set: (tx: Tx, price: NewPrice) => Promise<{ waits: boolean }>,
) {
  const priceListId = query.priceListId ?? null;
  const effectiveFrom = query.effectiveFrom ?? null;
  const prepare = async (tx: Tx, rows: Row[]) => {
    const branchNamed = await branchesByName(tx);
    const priceFrom = (originBranchId: number | null, { branch: _, ...row }: Row): NewPrice => ({
      ...{ ...row, priceListId, originBranchId, effectiveFrom },
    });
    // قبل أول سطر، فلا يظهر سعر من الملف نفسه كأنه السعر القديم
    const now = new Map<string, { own: number | null; paid: number | null }>();
    for (const row of rows) {
      const origin = row.branch === null ? null : branchNamed.find(row.branch);
      if (origin !== undefined) now.set(keyOf(row), await feesNow(tx, priceFrom(origin, row)));
    }
    return async (inner: Tx, row: Row): Promise<Applied> => {
      const price = priceFrom(row.branch === null ? null : branchNamed.of(row.branch), row);
      const { own, paid } = now.get(keyOf(row)) ?? { own: null, paid: null };
      if (own === price.fee) return { did: "same" };
      const { waits } = await set(inner, price);
      const after = price.fee ?? (await listedFee(inner, price, startOf(price)));
      const place = [
        ...[GOVERNORATES[row.governorate], zoneName(row.isCenter)],
        ...(row.branch === null ? [] : [`من ${row.branch}`]),
      ];
      return {
        did: waits ? "waiting" : own === null ? "added" : "changed",
        fee: { place: place.join("، "), before: paid, after },
      };
    };
  };
  return files.receive(actor, { kind: "prices", bytes, save, keyOf, prepare });
}

/** سعر الوجهة في مستواها وحده، وما يُدفع لها فعلاً */
async function feesNow(tx: Tx, price: NewPrice) {
  const own = await feeSetFor(tx, price);
  return { own, paid: own ?? (await listedFee(tx, price, startOf(price))) };
}

const startOf = ({ effectiveFrom }: NewPrice): Date =>
  effectiveFrom === null ? new Date() : new Date(effectiveFrom);

/** سعر هذه الوجهة في هذا المستوى وحده، يوم يبدأ السعر الجديد */
async function feeSetFor(tx: Tx, price: NewPrice): Promise<number | null> {
  const [current] = await tx
    .select({ fee: prices.fee })
    .from(prices)
    .where(
      and(
        price.priceListId === null
          ? isNull(prices.priceListId)
          : eq(prices.priceListId, price.priceListId),
        price.originBranchId === null
          ? isNull(prices.originBranchId)
          : eq(prices.originBranchId, price.originBranchId),
        eq(prices.governorate, price.governorate),
        eq(prices.isCenter, price.isCenter),
        lte(prices.effectiveFrom, startOf(price)),
      ),
    )
    .orderBy(desc(prices.effectiveFrom), desc(prices.id))
    .limit(1);
  return current?.fee ?? null;
}
