/** المناطق والأسعار والتجار ومتاجرهم */
import { GOVERNORATE_CODES, GOVERNORATES, type Governorate } from "@dahab/shared";
import type { Tx } from "../../db/client.ts";
import {
  areas,
  feeShares,
  merchants,
  priceFloors,
  priceLists,
  prices,
  stores,
} from "../../db/schema/index.ts";
import type { DemoBranch } from "./company.ts";

/** أسعار مخترعة، أقدم من كل شحنة وهمية */
const LONG_AGO = new Date("2024-01-01T00:00:00+03:00");
const FEES = { center: 5000, outskirts: 6000 };
const FLOORS = { center: 4000, outskirts: 5000 };
const LIST_FEES = { center: 4500, outskirts: 5500 };

const CENTER_AREAS = ["المركز", "حي الجامعة", "حي السلام", "حي الزهراء", "حي الأمير", "السوق"];
const OUTSKIRT_AREAS = ["القضاء الشمالي", "القضاء الجنوبي", "الريف"];
const SHOPS = ["أزياء ليان", "دار الكتاب", "عطور الشرق", "بيت الهدايا", "إلكترونيات المدى"];
const GOODS = ["ملابس", "كتب", "عطور", "هدايا", "إلكترونيات"];
const MERCHANTS_PER_BRANCH = 5;

/** محافظة بلا فرع يوصل إليها أقرب فرع في القائمة */
const NEAREST: Partial<Record<Governorate, Governorate>> = {
  duhok: "nineveh",
  halabja: "sulaymaniyah",
};

export async function addCatalog(tx: Tx, branches: DemoBranch[]) {
  const [list] = await tx.insert(priceLists).values({ name: "كبار التجار" }).returning();
  if (!list) throw new Error("no price list row");
  const zones = GOVERNORATE_CODES.flatMap((governorate) => [
    { governorate, isCenter: true, zone: "center" as const },
    { governorate, isCenter: false, zone: "outskirts" as const },
  ]);
  await tx.insert(prices).values(
    zones.flatMap(({ zone, ...to }) => [
      { ...to, priceListId: null, fee: FEES[zone], effectiveFrom: LONG_AGO },
      { ...to, priceListId: list.id, fee: LIST_FEES[zone], effectiveFrom: LONG_AGO },
    ]),
  );
  await tx.insert(priceFloors).values([
    ...zones.map(({ zone, ...to }) => ({
      ...to,
      kind: "delivery" as const,
      minFee: FLOORS[zone],
    })),
    { kind: "return" as const, minFee: 1000 },
  ]);
  await tx.insert(feeShares).values([
    { isCenter: true, destinationShare: 3000, effectiveFrom: LONG_AGO },
    { isCenter: false, destinationShare: 4000, effectiveFrom: LONG_AGO },
  ]);

  await tx.insert(areas).values(
    GOVERNORATE_CODES.flatMap((governorate) => {
      const served = branches.filter(
        (b) => b.governorate === (NEAREST[governorate] ?? governorate),
      );
      return [...CENTER_AREAS, ...OUTSKIRT_AREAS].map((name, index) => {
        const branch = served[index % served.length];
        if (!branch) throw new Error(`no demo branch delivers to ${governorate}`);
        const isCenter = index < CENTER_AREAS.length;
        return {
          governorate,
          name,
          isCenter,
          branchId: branch.id,
        };
      });
    }),
  );

  const merchantRows = await tx
    .insert(merchants)
    .values(
      branches.flatMap((branch, b) =>
        Array.from({ length: MERCHANTS_PER_BRANCH }, (_, m) => ({
          name: `${SHOPS[m % SHOPS.length]} ${GOVERNORATES[branch.governorate]}${b === 1 ? " الرصافة" : ""}`,
          phone: `0782${String(1_000_000 + b * MERCHANTS_PER_BRANCH + m)}`,
          branchId: branch.id,
          priceListId: m === 0 ? list.id : null,
          goodsType: GOODS[m % GOODS.length],
          allowOpen: m % 2 === 0,
          createdAt: LONG_AGO,
        })),
      ),
    )
    .returning();
  return merchantRows;
}

/** متجران لتاجر واحد: في فرعه وفي فرع آخر */
export async function addStores(tx: Tx, merchantId: number, here: DemoBranch, there: DemoBranch) {
  return tx
    .insert(stores)
    .values([
      { merchantId, name: "المتجر الأول", branchId: here.id, address: "شارع الرسول" },
      { merchantId, name: "المتجر الثاني", branchId: there.id, address: "شارع الأطباء" },
    ])
    .returning();
}
