/** المتابعة والقضايا والتذاكر والتغييرات، من عين الإدارة ومدير الفرع وموظف الدعم */
import { call, measure, OPEN, owner, PAGE, record, signIn, timed } from "./harness.ts";

export async function measureProblems() {
  const company = await signIn("role = 'hq_admin'");
  const manager = await signIn("role = 'branch_manager' and branch_id = 100");
  const support = await signIn("role = 'support' and branch_id = 100");
  const fromBranch = async (table: "cases" | "tickets") => {
    const { rows } = await owner.query<{ id: number }>(
      `select id from ${table} where branch_id = 100 order by random() limit 40`,
    );
    return rows.map(({ id }) => `/api/${table}/${id}`);
  };

  await measure("القضايا المفتوحة، كل الشركة", PAGE, company, ["/api/cases?view=working"]);
  await measure("القضايا المغلقة، كل الشركة", PAGE, company, ["/api/cases?view=closed"]);
  await measure("القضايا المغلقة، فرع واحد", PAGE, manager, ["/api/cases?view=closed"]);
  await measure("أعداد القضايا، كل الشركة", PAGE, company, ["/api/case-counts"]);
  await measure("أعداد القضايا، فرع واحد", PAGE, manager, ["/api/case-counts"]);
  await measure("فتح قضية", OPEN, manager, await fromBranch("cases"));

  await measure("التذاكر المفتوحة، كل الشركة", PAGE, company, ["/api/tickets"]);
  await measure("التذاكر المغلقة، كل الشركة", PAGE, company, ["/api/tickets?view=closed"]);
  await measure("تقييم سيئ، فرع واحد", PAGE, manager, ["/api/tickets?view=bad"]);
  await measure("أعداد التذاكر، كل الشركة", PAGE, company, ["/api/ticket-counts"]);
  await measure("أعداد التذاكر، فرع واحد", PAGE, support, ["/api/ticket-counts"]);
  await measure("فتح تذكرة", OPEN, support, await fromBranch("tickets"));

  await measure("المتابعة، كل الشركة", PAGE, company, ["/api/follow-ups"]);
  await measure("لوحة المتابعة، كل الشركة", PAGE, company, ["/api/follow-up-board"]);
  await measure("لوحة المتابعة، فرع واحد", PAGE, manager, ["/api/follow-up-board"]);
  await measureNext("المهمة التالية، فرع واحد", support);
  await measureNext("المهمة التالية، كل الشركة", company);

  await measure("التغييرات المنتظرة، كل الشركة", PAGE, company, ["/api/changes"]);
  await measure("كل التغييرات، فرع واحد", PAGE, manager, ["/api/changes?view=all"]);
}

/** المهمة التالية تُحجز لمن طلبها، فتُترك بعد كل قياس لتُحجز من جديد */
async function measureNext(name: string, cookie: string) {
  const times: number[] = [];
  for (let round = 0; round < 20; round++) {
    times.push(await timed(() => call(cookie, "POST", "/api/follow-ups/next")));
    await call(cookie, "POST", "/api/follow-ups/release");
  }
  record(name, OPEN, times);
}
