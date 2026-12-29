/** منصة فيها ألف تاجر: طلبات نظامها، ومستحقات تجارها كلهم في حساب واحد */
import { enterMerchant } from "./doors.ts";
import { app, call, measure, OPEN, onlyId, owner, PAGE, record, signIn, timed } from "./harness.ts";
import { addKey, order } from "./link.ts";

const BRANCH = 100;
const MERCHANTS = 1000;
const CREATE = 300;
const ROUNDS = 40;
/** عشرات الآلاف من الشحنات في قيد واحد، مرة في الأسبوع */
const PREPARE = 10_000;

export async function measurePartners() {
  const manager = await signIn(`role = 'branch_manager' and branch_id = ${BRANCH}`);
  const cashier = await signIn(`role = 'accountant' and branch_id = ${BRANCH}`);
  const partnerId = await gather();
  try {
    await measureRequests((await addKey(partnerId)).secret, partnerId);
    const path = `/api/merchants/${partnerId}`;
    await measure("شريك له 1000 تاجر: رصيده", PAGE, manager, [`${path}/balance`]);
    await measure("شريك: شحنات تجاره", PAGE, manager, [`${path}/dues`]);
    await measure("شريك: قائمة تجاره", OPEN, manager, [`${path}/partner/merchants`]);
    await measure("شريك: صفحته", OPEN, manager, [`${path}/partner`]);
    await measure("شريك: عمولاته", OPEN, manager, [`${path}/partner/commissions`]);
    await measurePortal(partnerId);
    await measurePayout(cashier, partnerId);
    await measure("تجار لهم مال جاهز، ومنهم الشريك", PAGE, cashier, [
      `/api/payable-merchants?branchId=${BRANCH}`,
    ]);
  } finally {
    await part();
  }
}

/** كل طلب يقول باسم أي تاجر هو */
async function measureRequests(secret: string, partnerId: number) {
  const { rows } = await owner.query<{ id: number }>(
    "select merchant_id as id from partner_links where partner_id = $1 limit $2",
    [partnerId, ROUNDS],
  );
  const times: number[] = [];
  for (const { id } of rows) {
    await owner.query("delete from rate_counters");
    const start = performance.now();
    const answer = await app.inject({
      ...{ method: "POST", url: "/v1/shipments", payload: order() },
      headers: { authorization: `Bearer ${secret}`, "dahab-merchant": String(id) },
    });
    if (answer.statusCode >= 400) throw new Error(answer.body);
    times.push(performance.now() - start);
  }
  record("شريك: إنشاء شحنة باسم تاجر", CREATE, times);
}

/** بوابته: تجاره كلهم، ثم واحد منهم */
async function measurePortal(partnerId: number) {
  const session = await enterMerchant(
    await onlyId(
      `select p.phone as id from merchant_members m join merchant_people p on p.id = m.person_id
       where m.merchant_id = $1 and m.job = 'owner'`,
      [partnerId],
    ),
  );
  const shop = await onlyId(
    // أول تجاره هو الكبير، وأرقام شحناته في القاعدة بغير شكل أرقامنا
    `select merchant_id as id from partner_links where partner_id = $1
     order by merchant_id offset 1 limit 1`,
    [partnerId],
  );
  const number = await onlyId(
    `select number as id from shipments where merchant_id = $1 and number not like 'BIG%'
     order by id desc limit 1`,
    [shop],
  );
  const open = (name: string, path: string, target = OPEN) =>
    measure(`بوابة الشريك: ${name}`, target, session, [`/api/merchant-app/partner${path}`]);
  await open("الرئيسية", "", PAGE);
  await open("تجاره", "/merchants");
  await open("تجار تركوه", "/merchants?view=past");
  await open("بحث في تجاره", "/merchants?q=M-77");
  await open("تاجر", `/merchants/${shop}`);
  await open("طلبات تاجر", `/merchants/${shop}/shipments`);
  await open("طلب", `/merchants/${shop}/shipments/${number}`);
  await open("مال تاجر", `/merchants/${shop}/dues`);
}

/** دفعة فيها كل ما ينتظر تجاره. تُلغى بعدها فتعود المستحقات */
async function measurePayout(cashier: string, merchantId: number) {
  const wanted = { merchantId, amount: null, method: "at_branch" };
  let id = 0;
  const open = await timed(async () => {
    id = (await call(cashier, "POST", "/api/payouts", wanted)).json().id;
  });
  record("شريك: تجهيز دفعة لكل تجاره", PREPARE, [open]);
  await measure("شريك: فتح دفعته", PAGE, cashier, [`/api/payouts/${id}`]);
  await call(cashier, "POST", `/api/payouts/${id}/cancel`, { note: "قياس" });
}

/** أول تاجر في الفرع بلا دفعة مفتوحة شريك، وألف غيره يصيرون تجاره في فرعه */
async function gather(): Promise<number> {
  const { rows } = await owner.query<{ id: number }>(
    `select id from merchants m where branch_id = $1 and is_active
       and not exists (select from payouts p where p.merchant_id = m.id and p.ended_at is null)
     order by id limit 1`,
    [BRANCH],
  );
  const partnerId = rows[0]?.id;
  if (partnerId === undefined) throw new Error(`no merchants in branch ${BRANCH}`);
  await owner.query(
    `create temp table gathered as
       select id, branch_id, row_number() over (order by id) as place
       from merchants where id <> ${partnerId} and is_active and phone <> '07999999999'
       order by id limit ${MERCHANTS};
     insert into partners (merchant_id, pays, requests_per_minute, created_by)
       select ${partnerId}, 'partner', 3000, id from users where role = 'hq_admin' limit 1
       on conflict do nothing;
     with members as (
       insert into merchant_members
         (merchant_id, job, full_name, powers, all_stores, discount_per_shipment, discount_per_day)
       select id, 'store_manager', 'شريك القياس', '{fee.read}', true, 0, 0 from gathered
       returning id, merchant_id)
     insert into merchant_keys
         (member_id, merchant_id, partner_id, name, mode, work, key_hash, tail, addresses)
       select id, merchant_id, ${partnerId}, 'شريك القياس', 'live', 'store',
         gen_random_uuid()::text, '', '{}' from members;
     insert into partner_links (partner_id, merchant_id, reference, name, status, key_id)
       select ${partnerId}, g.id, 'M-' || g.place, 'تاجر ' || g.place, 'active', k.member_id
       from gathered g join merchant_keys k on k.merchant_id = g.id and k.partner_id = ${partnerId};
     update merchants set branch_id = ${BRANCH}, partner_id = ${partnerId}, payee_id = ${partnerId}
       where id in (select id from gathered);
     update merchant_dues set payee_id = ${partnerId}
       where payout_id is null and merchant_id in (select id from gathered);
     analyze merchants, merchant_dues, partner_links;`,
  );
  return partnerId;
}

/** يعيد القاعدة كما كانت، فلا يتغير ما يقيسه غيره */
const part = () =>
  owner.query(
    `delete from partner_links where merchant_id in (select id from gathered);
     update merchant_keys set partner_id = null where partner_id is not null;
     update merchant_dues set payee_id = null
       where payee_id is not null and merchant_id in (select id from gathered);
     update merchants m set branch_id = g.branch_id, partner_id = null, payee_id = null
       from gathered g where g.id = m.id;
     delete from partners;
     drop table gathered;
     analyze merchants, merchant_dues, partner_links;`,
  );
