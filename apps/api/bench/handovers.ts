/** طلبات الاستلام والعد مع التجار، من عين الإدارة ومدير الفرع */
import { measure, OPEN, owner, PAGE, signIn } from "./harness.ts";

export async function measureHandovers() {
  const company = await signIn("role = 'hq_admin'");
  const manager = await signIn("role = 'branch_manager' and branch_id = 100");
  const { rows } = await owner.query<{ id: number }>(
    "select id from handovers where branch_id = 100 order by random() limit 40",
  );
  await measure("طلبات الاستلام، كل الشركة", PAGE, company, ["/api/pickups"]);
  await measure("طلبات الاستلام، فرع واحد", PAGE, manager, ["/api/pickups"]);
  await measure("طلبات انتهت، فرع واحد", PAGE, manager, ["/api/pickups?view=closed"]);
  await measure("عدّ لم ينتهِ، كل الشركة", PAGE, company, ["/api/handovers"]);
  await measure("عدّ انتهى، كل الشركة", PAGE, company, ["/api/handovers?view=done"]);
  await measure("رواجع سُلّمت، فرع واحد", PAGE, manager, ["/api/handovers?view=done&kind=return"]);
  await measure(
    "فتح كشف",
    OPEN,
    manager,
    rows.map(({ id }) => `/api/handovers/${id}`),
  );
}
