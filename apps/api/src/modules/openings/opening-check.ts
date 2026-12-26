/**
 * فحص ملفات الدفعة أمام بعضها وأمام النظام. لا يكتب شيئاً: يضع على كل سطر سبب رفضه، ويرجع
 * الشحنات الصحيحة ومعها ما عرفه عنها. يُعاد عند كل رفع، وعند التوقيع، وداخل معاملة الموافقة.
 */
import { type OpeningDueFields, openingLineProblem, placeKey } from "@dahab/shared";
import { eq, inArray, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { areas, branches, merchants, stores } from "../../db/schema/index.ts";
import { AppError } from "../../lib/errors.ts";
import { knownAreas } from "../areas/open-areas.ts";
import { findArea, isUnserved } from "../areas/written-area.ts";
import { priceShipment } from "../prices/pricing.ts";
import type { FileRow, FileRows, OpeningRecord } from "./opening-rows.ts";
import { type Carrier, carriersOf, takenNumbers } from "./opening-world.ts";

type MerchantRow = typeof merchants.$inferSelect;
type StoreRow = typeof stores.$inferSelect;

/** شحنة من الملف عُرف كل ما فيها، وجاهزة للدخول */
export interface MovedShipment {
  row: FileRow<"shipments">;
  merchant: MerchantRow;
  store: StoreRow | null;
  areaId: number;
  destinationBranchId: number;
  destinationShare: number;
  originBranchId: number;
  /** الفرع الذي هي فيه، أو الذي خرجت منه إذا كانت في الطريق */
  currentBranchId: number;
  nextBranchId: number | null;
  carrier: Carrier | null;
}
export interface MovedDue {
  row: FileRow<"dues">;
  merchant: MerchantRow;
  /** شحنته في الدفعة نفسها، دُفع ثمنها قبل تسليمها */
  isPrepaid: boolean;
}
export interface Checked {
  rows: FileRows;
  shipments: MovedShipment[];
  dues: MovedDue[];
}

/** سبب يُكتب على سطره، ويكمل الفحص بعده */
class Refusal extends Error {}
const refuse = (message: string): never => {
  throw new Refusal(message);
};
const judge = <Row extends { problem: string | null }, Found>(
  rows: Row[],
  read: (row: Row) => Found,
): Found[] =>
  rows.flatMap((row) => {
    try {
      return read(row);
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      row.problem = error.message;
      return [];
    }
  });

/** يرفض ما تكرر، ويذكر أول سطر فيه */
function once(what: string) {
  const seen = new Map<string, number>();
  return (key: string, line: number) => {
    const first = seen.get(key);
    if (first !== undefined) refuse(`${what} مكرر، أوله في السطر ${first}`);
    seen.set(key, line);
  };
}

export async function checkOpening(
  tx: Tx,
  opening: Pick<OpeningRecord, "id" | "branchId">,
  rows: FileRows,
): Promise<Checked> {
  const known = await knownMerchants(tx, rows);
  checkMerchants(rows.merchants, known);
  checkStaff(rows.staff);
  const taken = await takenNumbers(
    tx,
    opening.id,
    [...rows.shipments, ...rows.dues, ...rows.disputes].flatMap(
      ({ fields }) => fields.oldNumber ?? [],
    ),
  );
  const isFree = (number: string) => {
    const where = taken.get(number);
    if (where) refuse(`رقمها القديم مستعمل ${where}`);
  };
  const shipments = await checkShipments(tx, opening, rows.shipments, known, isFree);
  const dues = checkLines(opening, rows, known, isFree);
  return { rows, shipments, dues };
}

interface Known {
  byNumber: Map<string, MerchantRow>;
  byPhone: Map<string, MerchantRow>;
  stores: StoreRow[];
}
async function knownMerchants(tx: Tx, rows: FileRows): Promise<Known> {
  const numbers = [
    ...rows.merchants.map(({ fields }) => fields.oldNumber),
    ...[...rows.shipments, ...rows.dues, ...rows.disputes].map(({ fields }) => fields.merchant),
  ];
  const phones = rows.merchants.map(({ fields }) => fields.phone);
  const found = await tx
    .select()
    .from(merchants)
    .where(
      sql`${merchants.oldNumber} = any(${sql.param([...new Set(numbers)])}::text[])
        or ${merchants.phone} = any(${sql.param([...new Set(phones)])}::text[])`,
    );
  const ids = found.map(({ id }) => id);
  return {
    byNumber: new Map(found.flatMap((m) => (m.oldNumber ? [[m.oldNumber, m]] : []))),
    byPhone: new Map(found.map((m) => [m.phone, m])),
    stores: ids.length ? await tx.select().from(stores).where(inArray(stores.merchantId, ids)) : [],
  };
}

const merchantOf = ({ byNumber }: Known, number: string): MerchantRow =>
  byNumber.get(number) ?? refuse(`التاجر ${number} ليس له حساب. أنشئه من ملف التجار أولاً`);

function checkMerchants(rows: FileRow<"merchants">[], { byNumber, byPhone }: Known): void {
  const firsts = new Map<string, FileRow<"merchants">["fields"]>();
  const phones = new Map<string, string>();
  const newStore = once("المتجر");
  judge(rows, ({ line, fields }) => {
    const { oldNumber, name, phone, store } = fields;
    const first = firsts.get(oldNumber) ?? fields;
    if (first.name !== name || first.phone !== phone) {
      refuse(`رقم التاجر نفسه باسم أو هاتف آخر في سطر قبله`);
    }
    if ((phones.get(phone) ?? oldNumber) !== oldNumber) {
      refuse(`الهاتف نفسه للتاجر ${phones.get(phone)}`);
    }
    firsts.set(oldNumber, first);
    phones.set(phone, oldNumber);
    newStore(`${oldNumber} ${store ?? ""}`, line);
    const same = byNumber.get(oldNumber);
    if (same && same.phone !== phone) refuse(`رقمه القديم لتاجر آخر عندنا: ${same.name}`);
    const other = byPhone.get(phone)?.oldNumber;
    if (other && other !== oldNumber) refuse(`هاتفه لتاجر منقول برقم ${other}`);
  });
}

function checkStaff(rows: FileRow<"staff">[]): void {
  const newPhone = once("الهاتف");
  judge(rows, ({ line, fields }) => newPhone(fields.phone, line));
}

async function checkShipments(
  tx: Tx,
  opening: Pick<OpeningRecord, "branchId">,
  rows: FileRow<"shipments">[],
  known: Known,
  isFree: (number: string) => void,
): Promise<MovedShipment[]> {
  const everyBranch = await tx.select().from(branches).where(eq(branches.isActive, true));
  const branchNamed = (name: string) =>
    everyBranch.find((b) => placeKey(b.name) === placeKey(name))?.id ??
    refuse(`لا فرع باسم «${name}»`);
  const areas = await knownAreas(tx);
  const carriers = await carriersOf(tx, opening.branchId);
  const newNumber = once("الرقم القديم");
  const read = judge(rows, (row) => {
    const { fields, line } = row;
    newNumber(fields.oldNumber, line);
    isFree(fields.oldNumber);
    const merchant = merchantOf(known, fields.merchant);
    const store = storeOf(known, merchant, fields.store);
    const written = { province: fields.province, area: fields.area, address: fields.address };
    const { areaId } = findArea(written, areas, () => undefined);
    if (areaId === null) return refuse(`لا نعرف منطقة باسم «${fields.area}» في محافظتها`);
    if (isUnserved(areas, areaId)) return refuse(`لا يخدم «${fields.area}» فرع يعمل بهذا النظام`);
    const originBranchId = store?.branchId ?? merchant.branchId;
    const spot = spotOf(fields, { here: opening.branchId, originBranchId, branchNamed, carriers });
    return { row, merchant, store, areaId, originBranchId, ...spot };
  });
  return priceAll(tx, read);
}

function storeOf(known: Known, merchant: MerchantRow, name: string | null): StoreRow | null {
  const his = known.stores.filter((s) => s.merchantId === merchant.id && s.isActive);
  if (name === null) return his.length > 0 ? refuse("اكتب اسم المتجر، فللتاجر متاجر") : null;
  return (
    his.find((s) => placeKey(s.name) === placeKey(name)) ?? refuse(`ليس له متجر باسم «${name}»`)
  );
}

interface Around {
  here: number;
  originBranchId: number;
  branchNamed: (name: string) => number;
  carriers: (written: string) => Carrier[];
}
/** أين هي الآن، ومن يحملها */
function spotOf(
  { place, courier }: FileRow<"shipments">["fields"],
  { here, originBranchId, branchNamed, carriers }: Around,
): Pick<MovedShipment, "currentBranchId" | "nextBranchId" | "carrier"> {
  const carried = () => {
    if (courier === null) return refuse("اكتب اسم المندوب أو السائق الذي معه");
    const found = carriers(courier);
    if (found.length > 1) return refuse(`في الفرع أكثر من «${courier}». اكتب هاتفه بدل اسمه`);
    return found[0] ?? refuse(`لا مندوب في الفرع باسم «${courier}»`);
  };
  switch (place.at) {
    case "warehouse":
      return { currentBranchId: here, nextBranchId: null, carrier: null };
    case "courier":
      return { currentBranchId: here, nextBranchId: null, carrier: carried() };
    case "branch":
      return { currentBranchId: branchNamed(place.branch), nextBranchId: null, carrier: null };
    case "road": {
      const to = branchNamed(place.branch);
      const from = to === here ? originBranchId : here;
      if (from === to) return refuse("الطريق إلى الفرع نفسه. اكتب المخزن");
      return { currentBranchId: from, nextBranchId: to, carrier: carried() };
    }
  }
}

/** سعر التاجر الجديد لكل وجهة مرة واحدة: للمقارنة، ولحصة فرع التوصيل */
async function priceAll(
  tx: Tx,
  read: Omit<MovedShipment, "destinationBranchId" | "destinationShare">[],
): Promise<MovedShipment[]> {
  const ids = [...new Set(read.map(({ areaId }) => areaId))];
  const known = ids.length ? await tx.select().from(areas).where(inArray(areas.id, ids)) : [];
  const at = new Date();
  const prices = new Map<string, Awaited<ReturnType<typeof priceShipment>> | string>();
  const priced: MovedShipment[] = [];
  for (const moved of read) {
    const { merchant, store, originBranchId, row } = moved;
    const area = known.find(({ id }) => id === moved.areaId);
    if (!area) throw new Error(`area ${moved.areaId} vanished while checking an opening`);
    const key = [merchant.id, store?.id, originBranchId, area.id].join();
    const price =
      prices.get(key) ??
      (await priceShipment(tx, {
        ...{ merchantId: merchant.id, storeId: store?.id ?? null, area, at },
        ...{ priceListId: merchant.priceListId, originBranchId },
      }).catch((error) => {
        if (error instanceof AppError) return error.message;
        throw error;
      }));
    prices.set(key, price);
    if (typeof price === "string") {
      row.problem = price;
      continue;
    }
    row.price = price.fee;
    const { branchId: destinationBranchId } = area;
    priced.push({ ...moved, destinationBranchId, destinationShare: price.destinationShare });
  }
  return priced;
}

/** سطور التجار الموقّعة، ثم ما لم يُوقّع: يُفحص مثلها ولا يدخل الرصيد */
function checkLines(
  { branchId }: Pick<OpeningRecord, "branchId">,
  { shipments, dues, disputes }: FileRows,
  known: Known,
  isFree: (number: string) => void,
): MovedDue[] {
  const open = new Map(shipments.map(({ fields: f }) => [f.oldNumber, f.cash - f.fee]));
  const newNumber = once("رقم الشحنة");
  const check = (fields: OpeningDueFields, line: number, isSigned: boolean) => {
    const { oldNumber, reason, cash, fee, net } = fields;
    if ((oldNumber === null) === (reason === null)) {
      refuse("اكتب رقم الشحنة القديم، أو السبب إذا لم يكن عن شحنة. واحد منهما فقط");
    }
    const merchant = merchantOf(known, fields.merchant);
    if (merchant.branchId !== branchId) refuse("حساب هذا التاجر في فرع آخر، ورصيده في دفعته");
    if (oldNumber !== null) {
      newNumber(oldNumber, line);
      isFree(oldNumber);
    }
    const openNet = oldNumber === null ? null : (open.get(oldNumber) ?? null);
    const wrong = openingLineProblem({
      ...{ cash, fee, net, openNet, isSigned },
      hasNumber: oldNumber !== null,
    });
    if (wrong) refuse(wrong);
    return { merchant, isPrepaid: openNet !== null };
  };
  const signed = judge(dues, (row) => ({
    row,
    ...check(row.fields, row.line, row.fields.paper !== null),
  }));
  // ورقته لم تُوقّع بعد، فلا يُرفض بسببها
  judge(disputes, ({ fields, line }) => check(fields, line, true));
  return signed;
}
