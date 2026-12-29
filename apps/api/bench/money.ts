/** شاشات المال وعملياته، من جهة المحاسب والمدير والإدارة */
import type { Line } from "@dahab/shared";
import { postEntry } from "../src/lib/ledger.ts";
import { checkLedger } from "../src/modules/ledger-checks/nightly.ts";
import { call, db, measure, OPEN, owner, PAGE, record, signIn, timed } from "./harness.ts";

const BRANCH = 100;
/** الفحص يعمل بعد منتصف الليل، ويكفي أن ينتهي قبل أن يفتح أول مخزن */
const NIGHT = 10 * 60_000;
const PAYOUTS = 30;

export async function measureMoney() {
  const company = await signIn("role = 'hq_admin'");
  const manager = await signIn(`role = 'branch_manager' and branch_id = ${BRANCH}`);
  const cashier = await signIn(`role = 'accountant' and branch_id = ${BRANCH}`);
  const { rows: merchants } = await owner.query<{ id: number }>(
    "select merchant_id as id from payouts where branch_id = $1 group by 1 limit 40",
    [BRANCH],
  );
  const { rows: big } = await owner.query<{ id: number }>(
    "select id from merchants where phone = '07999999999'",
  );
  const here = `branchId=${BRANCH}`;
  const each = (path: string) => merchants.map(({ id }) => `/api/merchants/${id}/${path}`);

  await measure("أين النقد، كل الشركة", PAGE, company, ["/api/cash-line"]);
  await measure("أين النقد، فرع واحد", PAGE, manager, [`/api/cash-line?${here}`]);
  await measure("استلام النقد من المندوبين", PAGE, cashier, [`/api/cash-desk?${here}`]);
  await measure("ما عُدّ من نقد المندوبين", PAGE, manager, [`/api/cash-closings?${here}`]);
  await measure("تجار لهم مال جاهز", PAGE, cashier, [`/api/payable-merchants?${here}`]);
  await measure("دفعات تنتظر الموافقة، كل الشركة", PAGE, company, ["/api/payouts?view=approve"]);
  await measure("عدد الدفعات، كل الشركة", PAGE, company, ["/api/payout-counts"]);
  await measure("دفعات انتهت، فرع واحد", PAGE, manager, [`/api/payouts?view=done&${here}`]);
  await measure("رصيد تاجر", OPEN, manager, each("balance"));
  await measure("شحنات رصيده", OPEN, manager, each("dues"));
  await measure("رصيد تاجر له 876 ألف شحنة", PAGE, company, [
    `/api/merchants/${big[0]?.id}/balance`,
  ]);
  await measure("شحنات رصيده الكبير", PAGE, company, [`/api/merchants/${big[0]?.id}/dues`]);
  await measure("موعد الدفع لتاجر", OPEN, company, each("early-pay"));
  await measure("ما على الفرع توريده", PAGE, manager, [`/api/remit-plan?${here}`]);
  await measure("التوريد والتمويل، كل الشركة", PAGE, company, ["/api/cash-transfers"]);
  await measure("يوم الفرع", PAGE, manager, [`/api/branch-day?${here}`]);
  await measure("أيام الفروع المقفلة", PAGE, company, ["/api/branch-days"]);
  await measure("حركات الصندوق", PAGE, manager, [`/api/box-moves?${here}`]);
  await measure("جرد الصناديق", PAGE, company, ["/api/box-checks"]);
  await measure("المصروفات، كل الشركة", PAGE, company, ["/api/expenses"]);
  await measurePosting(merchants);
  await measurePreparing();
  await measureNight();
}

/** قيد واحد بحساب التطبيق المحدود، كما يكتبه كل تسليم ودفعة. ثم عكسه، فلا يتغير رصيد */
async function measurePosting(merchants: { id: number }[]) {
  const times: number[] = [];
  for (const { id } of merchants) {
    for (const change of [250, -250]) {
      const lines: Line[] = [
        { account: "merchant_due", merchantId: id, change },
        { account: "bank", change },
      ];
      const entry = {
        kind: "payout" as const,
        at: new Date(),
        branchId: BRANCH,
        actor: null,
      };
      times.push(await timed(() => db.asSystem((tx) => postEntry(tx, { ...entry, lines }))));
    }
  }
  record("كتابة قيد مالي", 50, times);
}

/** محاسب في كل فرع يجهز دفعة في اللحظة نفسها */
async function measurePreparing() {
  const { rows } = await owner.query<{ branchId: number; merchantId: number }>(
    `select distinct on (m.branch_id) m.branch_id as "branchId", m.id as "merchantId"
     from merchants m join merchant_dues d on d.merchant_id = m.id
     where d.cash_at is not null and d.paid_at is null and d.payout_id is null and d.void_at is null
       and m.branch_id <= $1 and m.phone <> '07999999999'
       and not exists (select from payouts p where p.merchant_id = m.id and p.ended_at is null)
     -- ما دون أقل دفعة يُرفض
     group by 1, 2 having sum(d.amount) > 100000 order by 1, 2`,
    [PAYOUTS],
  );
  const desks: { cookie: string; merchantId: number }[] = [];
  for (const { branchId, merchantId } of rows) {
    const cookie = await signIn(`role = 'accountant' and branch_id = ${branchId}`);
    desks.push({ cookie, merchantId });
  }
  const times = await Promise.all(
    desks.map(({ cookie, merchantId }) =>
      timed(() =>
        call(cookie, "POST", "/api/payouts", {
          merchantId,
          amount: null,
          method: "at_branch",
        }),
      ),
    ),
  );
  record(`تجهيز ${times.length} دفعة معاً`, PAGE, times);
}

/** أول فحص يقرأ الدفتر كله، وما بعده يقرأ آخر أسبوع. نقيس الثاني لأنه ما يتكرر كل ليلة */
async function measureNight() {
  const night = (day: string) => timed(() => db.asSystem((tx) => checkLedger(tx, day)));
  const first = await night("2000-01-01");
  console.error(`أول فحص مالي: ${Math.round(first)} ms`);
  record("الفحص المالي كل ليلة", NIGHT, [await night("2000-01-02")]);
}
