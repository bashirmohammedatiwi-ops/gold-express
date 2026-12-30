/** نقد وصل إلى عهدة ولم يُعدّ: مندوب سلّم، وصندوق محاسب تحرك، وتوريد خرج من الفرع إلى الإدارة */
import { randomUUID } from "node:crypto";
import { owner } from "./company.ts";
import { filled } from "./fill.ts";
import { ask, hire, staff, type Visitor } from "./logins.ts";
import { busiest, busyBranch, insider } from "./people.ts";

/** أرقام لا تشبه غيرها، فمن وجدها وجد هذا النقد لا غيره. والأخيرة بقيت مع المندوب */
export const NUMBERS = [171_250, 212_750, 148_750];
const KEPT = 95_750;
export const IN_BOX = 333_250;
export const REMITTED = 444_750;

async function must<Body>(
  visitor: Visitor,
  method: "GET" | "POST",
  url: string,
  payload?: object,
): Promise<Body> {
  const response = await ask(visitor, { method, url, payload });
  if (response.statusCode >= 300) throw new Error(`${method} ${url}: ${response.body}`);
  return response.json() as Body;
}
const sumOf = (all: number[]) => all.reduce((sum, one) => sum + one, 0);

interface Day {
  numbers: string[];
  /** كل رقم يُعرف منه ما يجب أن يسلّمه */
  secrets: number[];
  /** ما يُفتح برقمه من هذا اليوم */
  ids: Record<string, string>;
}

/** مندوب خرج بأربع شحنات وسلّم ثلاثاً، ولم يُعدّ نقده */
export async function deliver(courierId: string, courier: Visitor): Promise<Day> {
  const manager = await staff("مدير يومها", await hire("sweep_all", "branch", busyBranch));
  const numbers = await createAll([...NUMBERS, KEPT]);
  const { id } = await must<{ id: number }>(manager, "POST", "/api/scan-sessions", {
    ...{ kind: "go_out", branchId: Number(busyBranch), courierId },
  });
  for (const code of numbers) {
    const scan = { requestId: randomUUID(), code };
    await must(manager, "POST", `/api/scan-sessions/${id}/scans`, scan);
  }
  const day = `/api/couriers/${courierId}/day`;
  const { offer } = await must<{ offer: { fresh: number; kept: number; amount: number } }>(
    manager,
    "GET",
    day,
  );
  const taken = { count: offer.fresh + offer.kept, amount: offer.amount };
  await must(manager, "POST", `${day}/accept`, taken);
  const delivered = numbers.slice(0, NUMBERS.length);
  // كتب المندوب رمزاً وصل الزبون، فيُقبل تسليم الغالية
  await owner.query(
    `insert into delivery_codes (shipment_id, courier_id, way, code_hash, issued_by, issued_by_name,
       expires_at, used_at)
     select id, $2, 'customer', 'x', $2, 'مندوب', now(), now() from shipments where number = any($1)`,
    [delivered, courierId],
  );
  for (const [at, number] of delivered.entries()) {
    await must(courier, "POST", `/api/shipments/${number}/operations`, {
      ...{ requestId: randomUUID(), operation: "deliver", collected: NUMBERS[at] },
    });
  }
  const { rows } = await owner.query<{ fee: number }>(
    "select fee::int from shipments where number = any($1) order by id",
    [delivered],
  );
  const net = NUMBERS.map((amount, at) => amount - (rows[at]?.fee ?? 0));
  const [first = ""] = delivered;
  return {
    numbers: delivered,
    secrets: [...NUMBERS, ...net, sumOf(NUMBERS), sumOf(net), sumOf(NUMBERS) + KEPT],
    ids: { shipments: first, shown: first, stops: first, parcels: first },
  };
}

/** شحنات في مخزن الفرع، كأنها وصلته منذ قليل */
async function createAll(amounts: number[]): Promise<string[]> {
  const { rows } = await owner.query<{ id: number; governorate: string; store: number }>(
    `select id, governorate, (select min(id) from stores where merchant_id = $2 and is_active) as store
     from areas where branch_id = $1 order by id limit 1`,
    [busyBranch, busiest],
  );
  const [area] = rows;
  if (!area) throw new Error("the busiest branch has no area");
  const numbers: string[] = [];
  for (const codAmount of amounts) {
    const { number } = await must<{ number: string }>(insider.staff, "POST", "/api/shipments", {
      ...{ requestId: randomUUID(), merchantId: Number(busiest), storeId: area.store },
      ...{
        reference: null,
        recipientName: "زبون الفحص",
        recipientPhone: "07709998877",
        recipientPhone2: null,
      },
      ...{ governorate: area.governorate, areaId: area.id, address: "قرب الجسر", codAmount },
      ...{ declaredValue: null, pieces: 1, description: null, notes: null, allowOpen: false },
    });
    numbers.push(number);
  }
  await owner.query(
    `update shipments set status = 'at_warehouse', holder_type = 'branch', current_branch_id = $1
     where number = any($2)`,
    [busyBranch, numbers],
  );
  return numbers;
}

const post = (kind: string, lines: object[]) =>
  owner.query("select post_entry($1, now(), $2, null, null, null, 'الفحص', null, $3::jsonb)", [
    kind,
    busyBranch,
    JSON.stringify(lines),
  ]);
const boxOf = (userId: string) => ({
  kind: "cash_box",
  branch_id: Number(busyBranch),
  user_id: userId,
});

/** نقد في صندوق المحاسب نفسه. لا يعرف مجموعه حتى يجرده */
export const putInBox = (userId: string, amount = IN_BOX) =>
  post("transfer_received", [
    { ...boxOf(userId), amount },
    { kind: "bank", amount: -amount },
  ]);

/** توريد على الطريق إلى محاسب الإدارة */
export async function remit(): Promise<void> {
  await putInBox(filled.clerk, REMITTED);
  await owner.query(
    `insert into cash_transfers (kind, branch_id, status, required, sender_id, sender_name, sent, sent_at, seal)
     values ('remit', $1, 'sent', $2, $3, 'محاسب', $2, now(), 'ختم')`,
    [busyBranch, REMITTED, filled.clerk],
  );
  await post("transfer_sent", [
    { ...boxOf(filled.clerk), amount: -REMITTED },
    { kind: "cash_in_transit", branch_id: Number(busyBranch), amount: REMITTED },
  ]);
}
