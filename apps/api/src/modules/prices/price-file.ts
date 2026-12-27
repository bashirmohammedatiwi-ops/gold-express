/** أسعار قائمة واحدة، أو السعر العام، من ملف. كل سطر يمر بقواعد السعر الواحد: الحد والإشعار */
import type { priceFileQuery, priceSetBody, SetupFields } from "@dahab/shared";
import { and, desc, eq, isNull, lte } from "drizzle-orm";
import type { z } from "zod";
import type { Tx } from "../../db/client.ts";
import { prices } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import type { Applied, SetupFiles } from "../../lib/tables/setup-file.ts";
import { branchesByName } from "../organization/branch-names.ts";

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
  const prepare = async (tx: Tx) => {
    const branchOf = await branchesByName(tx);
    return async (inner: Tx, { branch, ...row }: Row): Promise<Applied> => {
      const originBranchId = branch === null ? null : branchOf(branch);
      const price = { ...row, priceListId, originBranchId, effectiveFrom };
      const before = await feeSetFor(inner, price);
      if (before === price.fee) return "same";
      if ((await set(inner, price)).waits) return "waiting";
      return before === null ? "added" : "changed";
    };
  };
  return files.receive(actor, { kind: "prices", bytes, save, keyOf, prepare });
}

/** سعر هذه الوجهة في هذا المستوى وحده، يوم يبدأ السعر الجديد */
async function feeSetFor(tx: Tx, price: NewPrice): Promise<number | null> {
  const start = price.effectiveFrom === null ? new Date() : new Date(price.effectiveFrom);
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
        lte(prices.effectiveFrom, start),
      ),
    )
    .orderBy(desc(prices.effectiveFrom), desc(prices.id))
    .limit(1);
  return current?.fee ?? null;
}
