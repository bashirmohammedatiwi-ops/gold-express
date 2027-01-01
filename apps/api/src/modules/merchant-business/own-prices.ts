/** أسعار التاجر كما سيدفعها: بدالة التسعير نفسها التي تُحسب بها شحنته */
import type { OwnFees, OwnGovernoratePrice, OwnPrices } from "@dahab/shared";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { agreements, stores } from "../../db/schema/index.ts";
import { notFound } from "../../lib/errors.ts";
import { type Member, worksIn } from "../../lib/member.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { type AreaFee, feesOf } from "../public-api/fee-table.ts";

type Price = Pick<NonNullable<OwnGovernoratePrice["center"]>, "fee" | "returnFee" | "isAgreed">;

export const ownPrices = (db: Db, member: Member, storeId?: number): Promise<OwnPrices> =>
  db.asMember(member, async (tx) => {
    const store = await storeOf(tx, member, storeId);
    const branchId = store?.branchId ?? member.branchId;
    const priced = (await feesOf(tx, member, store?.id ?? null)).filter(({ governorate }) =>
      worksIn(member, governorate),
    );
    const deals = await dealsOf(tx, priced);
    const { rules } = await elevated(tx, () => workplaceOf(tx, branchId));
    const { rows } = await tx.execute<{ name: string }>(
      sql`select name from branch_directory where id = ${branchId}`,
    );
    const ends = [...deals.values()].flatMap(({ endsAt }) => endsAt ?? []);
    return {
      ...{ storeId: store?.id ?? null, storeName: store?.name ?? null },
      branchName: rows[0]?.name ?? "",
      agreedUntil: ends.sort((a, b) => a.getTime() - b.getTime())[0]?.toISOString() ?? null,
      governorates: byGovernorate(priced, ({ fee, source, agreementId }) =>
        fee === null
          ? null
          : {
              fee,
              returnFee: deals.get(agreementId ?? 0)?.returnFee ?? rules.returnFee,
              isAgreed: source?.endsWith("agreement") ?? false,
            },
      ),
    };
  });

/** ما لا سعر له لا يُذكر، فيقول التطبيق إنه لا يعرفه */
export const ownFees = (db: Db, member: Member, asked?: number): Promise<OwnFees> =>
  db.asMember(member, async (tx) => {
    const storeId = (await storeOf(tx, member, asked))?.id ?? null;
    const areas = (await feesOf(tx, member, storeId)).flatMap(({ id, fee, governorate }) =>
      fee !== null && worksIn(member, governorate) ? [{ id, fee }] : [],
    );
    return {
      storeId,
      groups: [...Map.groupBy(areas, ({ fee }) => fee)].map(([fee, all]) => ({
        fee,
        areaIds: all.map(({ id }) => id),
      })),
    };
  });

/** بلا اختيار: أول متاجره المفتوحة. ومن لا متجر له يسأل عن حسابه */
async function storeOf(tx: Tx, member: Member, asked?: number) {
  const [store] = await tx
    .select({ id: stores.id, name: stores.name, branchId: stores.branchId })
    .from(stores)
    .where(
      and(
        eq(stores.merchantId, member.merchantId),
        eq(stores.isActive, true),
        member.allStores ? undefined : inArray(stores.id, [...member.storeIds]),
        asked === undefined ? undefined : eq(stores.id, asked),
      ),
    )
    .orderBy(asc(stores.id))
    .limit(1);
  if (asked !== undefined && !store) throw notFound("المتجر");
  return store;
}

/** الاتفاق نفسه ورقة عندنا، وما فيه من أجرة الراجع وموعد انتهائه يخص التاجر */
async function dealsOf(tx: Tx, priced: readonly AreaFee[]) {
  const ids = [...new Set(priced.flatMap(({ agreementId }) => agreementId ?? []))];
  const rows = await elevated(tx, () =>
    tx
      .select({ id: agreements.id, returnFee: agreements.returnFee, endsAt: agreements.endsAt })
      .from(agreements)
      .where(inArray(agreements.id, ids)),
  );
  return new Map(rows.map((row) => [row.id, row]));
}

/** سعر واحد للمركز وواحد للأطراف، وتحتهما المناطق التي تخالفهما وحدها */
function byGovernorate(
  priced: readonly AreaFee[],
  priceOf: (area: AreaFee) => Price | null,
): OwnGovernoratePrice[] {
  return [...Map.groupBy(priced, ({ governorate }) => governorate)].map(([governorate, areas]) => {
    const center = usual(areas.filter(({ isCenter }) => isCenter).map(priceOf));
    const outskirts = usual(areas.filter(({ isCenter }) => !isCenter).map(priceOf));
    return {
      ...{ governorate, center, outskirts },
      areas: areas.flatMap((area) => {
        const price = priceOf(area);
        const isUsual = same(price, area.isCenter ? center : outskirts);
        return price === null || isUsual ? [] : [{ name: area.name, ...price }];
      }),
    };
  });
}

const same = (a: Price | null, b: Price | null): boolean =>
  a?.fee === b?.fee && a?.returnFee === b?.returnFee && a?.isAgreed === b?.isAgreed;

/** السعر الذي عليه أكثر المناطق */
function usual(prices: readonly (Price | null)[]): Price | null {
  const groups = [...Map.groupBy(prices, (price) => JSON.stringify(price)).values()];
  return groups.sort((a, b) => b.length - a.length)[0]?.[0] ?? null;
}
