/** تقارير المال في شهر كامل، للشركة كلها ولفرع واحد. الهدف ثانية: يُفتح ولا يُنتظر */
import { measure, owner, PAGE, signIn } from "./harness.ts";

const BRANCH = 100;

export async function measureMoneyReports() {
  const company = await signIn("role = 'hq_admin' and is_active");
  const manager = await signIn(`role = 'branch_manager' and branch_id = ${BRANCH}`);
  const { rows } = await owner.query<{ last: string; id: number }>(
    `select (select max(day)::text from ledger_days) as last, id from accounts
     where kind = 'cash_box' and branch_id = $1 order by abs(balance) desc limit 1`,
    [BRANCH],
  );
  const { last = "", id = 0 } = rows[0] ?? {};
  // آخر شهر كامل فيه مال
  const end = new Date(`${last.slice(0, 7)}-01T00:00:00Z`);
  const to = new Date(end.getTime() - 86_400_000).toISOString().slice(0, 10);
  const month = `from=${to.slice(0, 7)}-01&to=${to}`;
  const here = `${month}&branchId=${BRANCH}`;
  const { rows: merchants } = await owner.query<{ id: number }>(
    `select merchant_id as id from profit_lines where branch_id = $1 and merchant_id is not null
     group by 1 order by count(*) desc limit 5`,
    [BRANCH],
  );

  const all = (name: string, url: string) =>
    measure(`${name}، شهر، كل الشركة`, PAGE, company, [`/api/${url}`]);
  await all("ربح الفروع", `reports/profits?${month}`);
  await all("ربح المحافظات", `reports/profits?${month}&by=governorate`);
  await all("ربح تجار فرع", `reports/profits?${here}&by=merchant`);
  await all("حساب الفروع مع الإدارة", `reports/settlements?${month}`);
  await all("مجموع المصروفات", `expenses/sums?${month}`);
  for (const day of [to, `${to.slice(0, 7)}-15`, `${to.slice(0, 7)}-16`]) {
    await measure(`المركز المالي آخر يوم ${day}`, PAGE, company, [
      `/api/reports/position?day=${day}`,
    ]);
  }
  await measure("أصحاب مستحق التجار", PAGE, company, [
    `/api/reports/position/accounts?item=merchants_due&day=${to}`,
  ]);
  const one = (name: string, urls: string[]) =>
    measure(`${name}، شهر، فرع واحد`, PAGE, manager, urls);
  await one("ربح الفرع", [`/api/reports/profits?${month}`]);
  await one("ربح تجاره", [`/api/reports/profits?${here}&by=merchant`]);
  await one(
    "شحنات تاجر",
    merchants.map((merchant) => `/api/reports/profits/lines?${here}&merchantId=${merchant.id}`),
  );
  await one("كل ما غيّر ربحه", [`/api/reports/profits/lines?${here}`]);
  await one("كشف حسابه مع الإدارة", [`/api/reports/settlements/statement?${here}`]);
  await one("كشف صندوق", [`/api/boxes/${id}/statement?${month}`]);
}
