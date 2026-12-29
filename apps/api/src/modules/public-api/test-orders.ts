/**
 * طلب تجريبي في عدة طرود: قواعد الحقيقي نفسها (order-parcels.ts) على جدول التجربة.
 * أجرة واحدة على أول ما يُسلَّم، وزبون واحد يتغير في كل طرد لم ينته.
 */
import { DELIVERED_STATUSES, FINAL_STATUSES } from "@dahab/shared";
import { and, asc, eq, type SQL } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { type TestSaved, testShipments } from "../../db/schema/index.ts";
import { sameStore } from "../../lib/scope.ts";

export type TestRow = typeof testShipments.$inferSelect;

/** طرود الطلب يجمعها رقمه عند التاجر، ففي المتجر الواحد لا يتكرر لغيرها */
type Sent = Pick<TestRow, "merchantId" | "storeId" | "reference">;
const ofOrder = ({ merchantId, storeId, reference }: Sent): SQL | undefined =>
  and(
    eq(testShipments.merchantId, merchantId),
    sameStore(testShipments.storeId, storeId),
    eq(testShipments.reference, reference),
  );

const rowsOf = (tx: Tx, row: Sent) =>
  tx.select().from(testShipments).where(ofOrder(row)).orderBy(asc(testShipments.id));
export const orderRows = async (tx: Tx, row: Sent): Promise<TestRow[]> => rowsOf(tx, row);

/** كلها بترتيب واحد، فلا ينتظر تغييران أحدهما الآخر */
export const lockOrder = async (tx: Tx, row: TestRow): Promise<TestRow[]> =>
  rowsOf(tx, row).for("update");

const SHARED = [
  ...(["name", "phone", "phone2", "province", "province_code", "area", "address"] as const),
];
const isOpen = ({ status }: TestSaved) => !FINAL_STATUSES.includes(status);
const isGiven = ({ status }: TestSaved) =>
  (DELIVERED_STATUSES as readonly string[]).includes(status);
const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

interface Parcel {
  id: number;
  shipment: TestSaved;
}

/** طرود الطلب بعد تغيير واحد منها. before هو قبل تغييره، وrows كلها ومنها هو */
export function settled(
  before: TestRow,
  shipment: TestSaved,
  rows: readonly TestRow[],
): { shipment: TestSaved; others: Parcel[] } {
  const others = rows.filter(({ id }) => id !== before.id);
  if (others.length === 0) return { shipment, others: [] };
  const isNew = SHARED.filter((key) => !sameValue(before.shipment[key], shipment[key]));
  const said = Object.fromEntries(isNew.map((key) => [key, shipment[key]]));
  // المنطقة وحدها تغيّر الأجرة، وقد تكون أجرة هذا الطرد على غيره
  const isPriced = isNew.includes("area");
  let own = isPriced ? shipment : { ...shipment, fee: before.shipment.fee };
  let rest: Parcel[] = others.map(({ id, shipment: one }) => ({
    id,
    shipment: isOpen(one) && !one.is_returning ? { ...one, ...said } : one,
  }));
  const setFee = (id: number, fee: number | null) => {
    rest = rest.map((one) => (one.id === id ? { id, shipment: { ...one.shipment, fee } } : one));
  };
  const bearer = rest.find(({ shipment: { fee, ...one } }) => fee && !isGiven({ ...one, fee }));
  if (isPriced) {
    // منطقة جديدة: الأجرة الجديدة على من كانت عليه، والبقية بلا أجرة
    const { fee } = own;
    for (const { id, shipment: one } of rest) if (isOpen(one)) setFee(id, fee && 0);
    if (bearer && fee) {
      setFee(bearer.id, fee);
      own = { ...own, fee: 0 };
    }
  } else if (isGiven(own) && bearer) {
    own = { ...own, fee: (own.fee ?? 0) + (bearer.shipment.fee ?? 0) };
    setFee(bearer.id, 0);
  } else if (!isOpen(own) && !isGiven(own) && own.fee) {
    const [next] = rest
      .filter(({ shipment: one }) => isOpen(one))
      .toSorted((a, b) => rank(a.shipment) - rank(b.shipment));
    if (next) {
      setFee(next.id, own.fee);
      own = { ...own, fee: 0 };
    }
  }
  const changed = rest.filter(({ id, shipment: one }) => {
    const was = others.find((row) => row.id === id);
    return !sameValue(was?.shipment, one);
  });
  return { shipment: own, others: changed };
}
/** ما يمشي إلى الزبون قبل ما يعود منه، ثم الأكبر مبلغاً */
const rank = ({ is_returning, cod_amount }: TestSaved) =>
  (is_returning ? 1_000_000_000 : 0) - cod_amount;

export async function saveOthers(tx: Tx, others: readonly Parcel[]): Promise<TestRow[]> {
  const saved: TestRow[] = [];
  for (const { id, shipment } of others) {
    const where = eq(testShipments.id, id);
    saved.push(...(await tx.update(testShipments).set({ shipment }).where(where).returning()));
  }
  return saved;
}

/** لصفحة الزبون: بقية طرود طلبه، بلا صاحب يُسأل عنه */
export const siblingsForPage = (tx: Tx, row: TestRow): Promise<TestRow[]> =>
  elevated(tx, async () => (await orderRows(tx, row)).filter(({ id }) => id !== row.id));
