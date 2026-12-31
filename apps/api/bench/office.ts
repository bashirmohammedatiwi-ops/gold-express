/** شاشات المكتب: ما يفتحه المدير ليقرر، وما يعمله الموظف على مئة شحنة معاً */
import { randomUUID } from "node:crypto";
import {
  addDays,
  CHARGE_VIEW_CODES,
  CHARGE_VIEWS,
  COMPENSATION_VIEWS,
  EARLY_PAY_VIEW_LABELS,
  EARLY_PAY_VIEWS,
  GOODS_VIEW_LABELS,
  GOODS_VIEWS,
  isoDayOf,
  MOST_BULK,
} from "@dahab/shared";
import { enterCarrier, enterMerchant } from "./doors.ts";
import { call, measure, OPEN, onlyId, owner, PAGE, record, signIn, timed } from "./harness.ts";

/** فرع فيه ما في غيره، لا أكبرها. والمئة المحددة من أكبرها، ففي غيره أقل منها */
const BRANCH = 101;
const BIGGEST = 100;
const ROUNDS = 20;
/** ورقة من خمسة آلاف سطر أو مئة ملصق: ملف يُنزّل، لا شاشة */
const FILE = 5000;
const AT_ONCE = 2000;
const TODAY = isoDayOf(new Date());

const column = async (query: string, values: unknown[] = []) =>
  (await owner.query<{ one: string }>(query, values)).rows.map(({ one }) => one);

/** عمل يتكرر بمضمون جديد كل مرة. ما وُضع له حد في الدقيقة يُقاس كأنه لأناس كثيرين */
async function each(name: string, target: number, run: () => Promise<unknown>) {
  const times: number[] = [];
  for (let round = -5; round < ROUNDS; round++) {
    await owner.query("delete from rate_counters");
    const took = await timed(run);
    if (round >= 0) times.push(took);
  }
  record(name, target, times);
}

export async function measureOffice() {
  const boss = await signIn("role = 'hq_admin' and is_active");
  const manager = await signIn(`role = 'branch_manager' and branch_id = ${BRANCH}`);
  const people = {
    "كل الشركة": boss,
    إقليم: await signIn("role = 'region_manager' and is_active"),
    فرع: manager,
  };
  const everyone = async (name: string, path: string, target = PAGE) => {
    for (const [who, session] of Object.entries(people))
      await measure(`${name}، ${who}`, target, session, [`/api/${path}`]);
  };
  await everyone("الأكياس", "bags");
  await everyone("بلاغات الطريق", "courier-reports");
  for (const view of CHARGE_VIEW_CODES)
    await everyone(`التحميل: ${CHARGE_VIEWS[view]}`, `charges?view=${view}`);
  for (const view of GOODS_VIEWS)
    await everyone(`بضاعة الشركة: ${GOODS_VIEW_LABELS[view]}`, `company-goods?view=${view}`);
  await everyone("بضاعة طال بقاؤها", "company-goods?view=stored&late=true");
  for (const view of COMPENSATION_VIEWS)
    await everyone(`التعويضات: ${view}`, `compensations?view=${view}`);
  for (const view of EARLY_PAY_VIEWS)
    await everyone(`الدفع قبل الموعد: ${EARLY_PAY_VIEW_LABELS[view]}`, `early-pays?view=${view}`);
  await everyone("إجازات المندوبين", `courier-leaves?branchId=${BRANCH}`);
  await everyone("من يُختار في القضية", `case-people?q=${encodeURIComponent("مندوب")}`, OPEN);
  await everyone("أعداد الاتفاقيات", "agreements/counts");
  await everyone("الفروع", "branches");
  await everyone("ما يورده كل فرع", "remit-branches");
  await everyone("الأدوار", "roles");
  await everyone("قواعد العمل", "work-rules");
  await everyone("التذكرة التالية", "tickets/next", OPEN);
  await everyone("ما أتابعه", "follow-ups/mine");
  await everyone("ما فُحص عند الاستلام", "pickup-checks");
  await everyone("التقرير اليومي", "reports/daily?from=today&to=today");
  await everyone("الخريطة", "reports/map");
  await measure("الرسوم الرسمية", PAGE, boss, ["/api/official-fees"]);
  await measure("من يأخذ الشحنة اليوم", OPEN, manager, [
    `/api/dispatch/available?branchId=${BRANCH}&day=${TODAY}`,
  ]);
  const trips = await column(
    "select id as one from trips where from_branch_id = $1 or to_branch_id = $1 order by id desc limit 40",
    [BRANCH],
  );
  await measure(
    "رحلة واحدة",
    OPEN,
    manager,
    trips.map((id) => `/api/trips/${id}`),
  );

  await measureHundred(boss);
  await measureMoves(boss);
  await measureBlankLabels();
  await measureCarrierReturns();
  await measureTeam();
}

/** مئة شحنة محددة: لصق أرقامها، ومعاينة عمل عليها، وملصقاتها، وطرد يُضاف إلى واحدة منها */
async function measureHundred(boss: string) {
  const manager = await signIn(`role = 'branch_manager' and branch_id = ${BIGGEST}`);
  const waiting = await column(
    `select number as one from shipments where current_branch_id = $1 and status = 'at_warehouse'
       and direction = 'forward' and number ~ '^[0-9]' order by id desc limit 2000`,
    [BIGGEST],
  );
  const hundred = (round: number) =>
    Array.from({ length: MOST_BULK }, (_, n) => waiting[(round * 37 + n) % waiting.length] ?? "");
  const rounds = Array.from({ length: ROUNDS }, (_, round) => [...new Set(hundred(round))]);
  for (const [who, session] of Object.entries({ "كل الشركة": boss, "أكبر فرع": manager })) {
    const me = (await call(session, "GET", "/api/auth/me")).json();
    const expectedUserId = me.user?.id ?? me.id;
    await measure(
      `لصق 100 رقم، ${who}`,
      OPEN,
      session,
      ["/api/shipments/selection"],
      rounds.map((numbers) => ({ expectedUserId, numbers })),
    );
  }
  const courierId = await onlyId(
    "select id from users where role = 'courier' and is_active and branch_id = $1 order by id limit 1",
    [BIGGEST],
  );
  const items = (numbers: string[]) =>
    numbers.map((number) => ({ number, requestId: randomUUID() }));
  for (const [name, action] of [
    ["إسناد 100", { action: "assign", courierId, day: TODAY }],
    ["إلغاء 100", { action: "cancel" }],
  ] as const)
    await measure(
      `معاينة ${name}، فرع`,
      AT_ONCE,
      manager,
      ["/api/shipments/bulk/preview"],
      rounds.map((numbers) => ({ ...action, items: items(numbers) })),
    );
  await measure(
    "ملصقات 100 شحنة",
    FILE,
    manager,
    rounds.map((numbers) => `/api/labels?numbers=${numbers.join(",")}`),
  );
  // يزيد ما دام الطلب عند تاجره
  const orders = await column(
    `select number as one from shipments where origin_branch_id = $1 and status = 'new'
       and order_number is null and split_from_id is null and number ~ '^[0-9]' limit 200`,
    [BIGGEST],
  );
  const writer = await signIn(`role = 'operations' and branch_id = ${BIGGEST}`);
  await each("إضافة طرد إلى طلب", OPEN, async () => {
    await call(writer, "POST", `/api/shipments/${orders.pop()}/parcels`, {
      ...{ requestId: randomUUID(), codAmount: 25_000, declaredValue: null },
      ...{ pieces: 1, description: "طرد ثانٍ" },
    });
  });
}

/** أكبر ما يُنزّل مباشرة: خمسة آلاف سطر، شحنات وحدها أو شحنات مع حركتها */
async function measureMoves(boss: string) {
  // أقرب ما يكون إلى الحد ولا يتجاوزه في هذه الأيام
  const to = addDays(TODAY, -8);
  const nearest = async (filter: string, of: string, days: number, lines: string) => {
    const from = addDays(to, 1 - days);
    const { rows } = await owner.query<{ one: string; lines: number }>(
      `select ${of} as one, sum(${lines})::int as lines from shipments s
       where created_at >= $1::timestamp at time zone 'Asia/Baghdad'
         and created_at < ($2::date + 1)::timestamp at time zone 'Asia/Baghdad'
       group by 1 having sum(${lines}) <= 4950 order by 2 desc limit 1`,
      [from, to],
    );
    const [found] = rows;
    if (!found) throw new Error("nothing under 5000 lines");
    const url = `/api/exports/shipments?format=xlsx&${filter}=${found.one}`;
    return { lines: found.lines, url: `${url}&createdFrom=${from}&createdTo=${to}` };
  };
  const file = async (url: string) => {
    const { headers } = await call(boss, "GET", url);
    if (!String(headers["content-type"]).includes("sheet")) throw new Error("not a file");
  };
  const listed = await nearest("governorate", "governorate", 3, "1");
  await each(`ملف ${listed.lines} شحنة`, FILE, () => file(listed.url));
  const moved = await nearest(
    "fromBranchId",
    "origin_branch_id",
    7,
    "1 + (select count(*) from shipment_events e where e.shipment_id = s.id and e.at >= s.created_at)",
  );
  await each(`ملف شحنات وحركتها، ${moved.lines} سطراً`, FILE, () => file(`${moved.url}&moves=true`));
}

/** ملصقات يطبعها التاجر قبل أن يعرف زبونه */
async function measureBlankLabels() {
  const { rows } = await owner.query<{ phone: string }>(
    `select p.phone from merchant_blank_labels l join merchant_members m on m.id = l.issued_by
     join merchant_people p on p.id = m.person_id where l.used_at is null limit 1`,
  );
  const session = await enterMerchant(rows[0]?.phone ?? "");
  const base = "/api/merchant-app/blank-labels";
  await measure("ملصقات جاهزة: آخر الدفعات", OPEN, session, [base]);
  let last = "";
  await each("ملصقات جاهزة: 100 جديدة", OPEN, async () => {
    last = randomUUID();
    await call(session, "POST", base, { storeId: null, requestId: last, count: 100 });
  });
  await each("ملصقات جاهزة: ورقة 100", FILE, () =>
    call(session, "GET", `${base}/${last}?paper=label`),
  );
}

/** مئة شحنة تقول شركة التوصيل إنها أرجعتها، ثم يستلمها مخزننا واحدة واحدة */
async function measureCarrierReturns() {
  const phone = "07910000001";
  const carrier = await enterCarrier(phone);
  const carrierId = await onlyId("select carrier_id as id from carrier_users where phone = $1", [
    phone,
  ]);
  const { rows } = await owner.query<{ number: string; branch: number }>(
    `select s.number, coalesce(s.current_branch_id, s.origin_branch_id) as branch
     from carrier_parcels p join shipments s on s.id = p.shipment_id
     where p.carrier_id = $1 and p.status = 'held' and p.said_returned_at is null
       and s.return_decided_at is not null and s.holder_type = 'carrier'
     order by p.id desc limit 3000`,
    [carrierId],
  );
  const left = rows.map(({ number }) => number);
  await each("شركة توصيل تقول أرجعت 100", AT_ONCE, async () => {
    const answer = await call(carrier, "POST", "/api/carrier-app/parcels/send-back", {
      numbers: left.splice(0, MOST_BULK),
    });
    if (answer.json().sentBack !== MOST_BULK) throw new Error(answer.body);
  });
  const branchId = rows[0]?.branch;
  const store = await signIn(`role = 'operations' and branch_id = ${branchId}`);
  await measure("شركة توصيل: ما قالت إنها أرجعته", PAGE, store, [
    `/api/carriers/${carrierId}/parcels?filter=sent_back`,
  ]);
  await measure("عمل المخزن مع شركات التوصيل", PAGE, store, [
    `/api/carrier-work?branchId=${branchId}`,
  ]);
  const back = await column(
    `select s.number as one from carrier_parcels p join shipments s on s.id = p.shipment_id
     where p.carrier_id = $1 and p.status = 'held' and p.said_returned_at is not null
       and coalesce(s.current_branch_id, s.origin_branch_id) = $2 limit 100`,
    [carrierId, branchId],
  );
  await each("شركة توصيل: استلام راجع واحد", 200, () =>
    call(store, "POST", `/api/carriers/${carrierId}/returns`, { branchId, code: back.pop() }),
  );
  // حتى يجد القياس التالي ما يعيده
  await owner.query(
    `update carrier_parcels set said_returned_at = null
     where carrier_id = ${carrierId} and status = 'held' and said_returned_at is not null;
     delete from carrier_updates where carrier_id = ${carrierId} and external_id like 'portal:returned:%'`,
  );
}

/** المندوب وفريقه، وأيامه الماضية */
async function measureTeam() {
  const courier = await signIn(
    `id = (select holder_user_id from shipments where status = 'out_for_delivery'
       and holder_user_id is not null and current_branch_id = ${BRANCH}
       group by 1 order by count(*) desc limit 1)`,
  );
  await measure("تطبيق المندوب: فريقه", OPEN, courier, ["/api/courier-app/team"]);
  await measure("تطبيق المندوب: أيامه الماضية", OPEN, courier, ["/api/courier-app/days"]);
}
