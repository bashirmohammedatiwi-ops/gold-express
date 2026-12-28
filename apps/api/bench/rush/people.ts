/** من يعمل في ساعة الذروة، وما بيد كل منهم: مئة فرع، في كل منها مخزن ومندوب ومدير ونظام تاجر */
import { ORIGIN, owner, signIn } from "../harness.ts";
import { addKey } from "../link.ts";

export interface Parcel {
  number: string;
  amount: number;
}
export interface Branch {
  id: number;
  manager: string;
  /** جلسة المخزن، وعمل الإدخال المفتوح فيها */
  store: { cookie: string; parcels: Parcel[] };
  courier: { cookie: string; parcels: Parcel[] };
  secret: string;
}
export interface People {
  company: string;
  branches: Branch[];
  /** شحنات في الطريق يفتح أصحابها صفحاتها */
  tracked: string[];
}

export const asStaff = (cookie: string) => ({ origin: ORIGIN, cookie: `dahab_session=${cookie}` });

const parcelsOf = async (query: string, values: unknown[]) =>
  (await owner.query<Parcel>(query, values)).rows;

export async function gather(count: number, scans: number, visits: number): Promise<People> {
  const branches: Branch[] = [];
  for (let id = 1; id <= count; id++) branches.push(await gatherBranch(id, scans, visits));
  const { rows } = await owner.query<{ token: string }>(
    `select tracking_token as token from shipments
     where status = 'out_for_delivery' and length(tracking_token) > 20 limit 2000`,
  );
  const tracked = rows.map(({ token }) => token);
  return { company: await signIn("role = 'hq_admin'"), branches, tracked };
}

/** كل تشغيل يُدخل شحنات ويسلّمها، فتنفد بعد تشغيلات كثيرة */
const outOfWork = (branchId: number, what: string) =>
  new Error(`نفد عمل الفرع ${branchId}: ${what}. املأ القاعدة من جديد: pnpm bench:fill`);

async function gatherBranch(id: number, scans: number, visits: number): Promise<Branch> {
  const at = `branch_id = ${id}`;
  // يعود بعض ما في المخزن إلى أصحابه ليُستلم من جديد
  const received = await parcelsOf(
    `update shipments set status = 'new', holder_type = 'merchant', holder_user_id = null
     where id in (select id from shipments
       where current_branch_id = $1 and origin_branch_id = $1 and status = 'at_warehouse' limit $2)
     returning number, cod_amount::int as amount`,
    [id, scans],
  );
  const { rows: couriers } = await owner.query<{ id: string }>(
    `select u.id from users u join shipments s
       on s.holder_user_id = u.id and s.status = 'out_for_delivery'
     where u.${at} and u.role = 'courier' group by u.id order by count(*) desc limit 1`,
  );
  const courierId = couriers[0]?.id;
  if (!courierId) throw outOfWork(id, "لا مندوب معه شحنات");
  // يحمل في قياسنا ما يحمله زملاؤه، فلا يدخل ألف مندوب. والتسليم يُحسب ليوم دخولها قائمته
  const carried = await parcelsOf(
    `update shipments set holder_user_id = $2,
       listed_at = coalesce(listed_at, status_changed_at), went_out_at = coalesce(went_out_at, status_changed_at)
     where id in (select id from shipments
       where current_branch_id = $1 and status = 'out_for_delivery' order by id limit $3)
     returning number, cod_amount::int as amount`,
    [id, courierId, visits],
  );
  if (received.length < scans || carried.length < visits) {
    throw outOfWork(
      id,
      `في مخزنه ${received.length} من ${scans}، ومع مندوبه ${carried.length} من ${visits}`,
    );
  }
  const { rows: merchants } = await owner.query<{ id: number }>(
    `select id from merchants where ${at} and is_active order by id limit 1`,
  );
  return {
    id,
    manager: await signIn(`role = 'branch_manager' and ${at}`),
    store: { cookie: await signIn(`role = 'operations' and ${at}`), parcels: received },
    courier: { cookie: await signIn(`id = '${courierId}'`), parcels: carried },
    secret: (await addKey(merchants[0]?.id ?? 0)).secret,
  };
}
