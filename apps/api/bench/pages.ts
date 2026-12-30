/**
 * صفحات العمل اليومي لمدير الإدارة ومدير الإقليم ومدير الفرع: كل مسار قراءة، بالمدة التي يفتحها
 * الناس وبأطولها. الصفحة ثانية، والبحث وفتح شيء واحد نصفها.
 */
import { isoDayOf, RETURN_LIST_LABELS, RETURN_LISTS } from "@dahab/shared";
import { measure, OPEN, owner, PAGE, signIn } from "./harness.ts";

const BRANCH = 100;
/** فرع فيه ما في غيره، لا أكبرها */
const USUAL_BRANCH = 101;

export async function measurePages() {
  const people = {
    "كل الشركة": await signIn("role = 'hq_admin' and is_active"),
    إقليم: await signIn("role = 'region_manager' and is_active"),
    "أكبر فرع": await signIn(`role = 'branch_manager' and branch_id = ${BRANCH}`),
    فرع: await signIn(`role = 'branch_manager' and branch_id = ${USUAL_BRANCH}`),
  };
  type Who = keyof typeof people;
  const everyone = async (name: string, urls: string[], target = PAGE) => {
    for (const [who, session] of Object.entries(people))
      await measure(`${name}، ${who}`, target, session, urls);
  };
  /** ما يُفتح لفرع واحد: الإدارة تختاره، ومديره يعمل فيه */
  const ofBranch = async (name: string, path: string, target = PAGE) => {
    const url = (branchId: number) => `/api/${path.replace("$branch", String(branchId))}`;
    await measure(`${name}، أكبر فرع`, target, people["أكبر فرع"], [url(BRANCH)]);
    await measure(`${name}، فرع`, target, people.فرع, [url(USUAL_BRANCH)]);
  };
  const one = (who: Who, name: string, urls: string[], target = OPEN) =>
    measure(`${name}، ${who}`, target, people[who], urls);
  const idsOf = async (query: string) =>
    (await owner.query<{ id: string }>(query)).rows.map(({ id }) => id);

  await ofBranch("مسحات الفرع اليوم", "scans?branchId=$branch&from=today&to=today");
  await ofBranch("مسحات الفرع 30 يوماً", "scans?branchId=$branch&from=today-29&to=today");
  await ofBranch(
    "المرفوضة منها",
    "scans?branchId=$branch&from=today-29&to=today&outcome=refused&reason=not_on_trip",
  );
  await ofBranch("أسباب الرفض", "scan-refusals?branchId=$branch&from=today-29&to=today");
  await everyone("أعمال المسح", ["/api/scan-sessions"]);
  await everyone("أعمال المسح المفتوحة", ["/api/scan-sessions?open=true"]);
  await ofBranch("أعداد الراجع", "return-counts?branchId=$branch");
  for (const list of RETURN_LISTS)
    await ofBranch(RETURN_LIST_LABELS[list], `returns?branchId=$branch&list=${list}`);
  await ofBranch("الراجع مجموعاً", "return-groups?branchId=$branch&list=to_merchants");

  const today = isoDayOf(new Date());
  await everyone("كشوف المندوبين", ["/api/manifests"]);
  await everyone("كشوف يوم", [`/api/manifests?day=${today}`]);
  const manifests = await idsOf(
    `select id from courier_manifests where branch_id = ${USUAL_BRANCH} order by id desc limit 40`,
  );
  await one(
    "فرع",
    "كشف واحد",
    manifests.map((id) => `/api/manifests/${id}`),
  );
  await one(
    "كل الشركة",
    "بحث عن كشف برقمه",
    manifests.map((id) => `/api/manifests?q=${id}`),
  );
  await ofBranch("مناطق المندوبين", "dispatch/areas?branchId=$branch");
  await everyone("الرحلات التي انطلقت في شهر", ["/api/trips?leftFrom=today-29&leftTo=today"]);
  await everyone("رحلات بلا كلفة", ["/api/trips?cost=none"]);
  await everyone("المسارات", ["/api/branch-routes"]);
  await everyone("كلفة النقل، شهر", ["/api/reports/transport?from=today-29&to=today"]);
  await everyone("كلفة النقل حسب الفرع", [
    "/api/reports/transport?from=today-29&to=today&by=branch",
  ]);

  await everyone("التغطيات", ["/api/covers", "/api/covers?state=live"]);
  await one("فرع", "أين يعمل الموظف", ["/api/auth/work"]);
  await ofBranch("ما ينقص الفرع", "branches/$branch/needs");
  await one("كل الشركة", "إغلاق أكبر فرع", [`/api/branches/${BRANCH}/closing`], PAGE);
  await one("كل الشركة", "مندوبون يمنعون إغلاقه", [
    `/api/branches/${BRANCH}/closing-items?reason=courier_shipments`,
  ]);
  await everyone("المستخدمون", ["/api/users"]);
  await everyone("الأسباب", ["/api/reasons"]);

  await everyone("سجل التغييرات", ["/api/audit"]);
  await everyone("سجل نوع واحد", ["/api/audit?action=user.updated"]);
  await everyone("سجل مجموعة في شهر", ["/api/audit?group=cash&from=today-29&to=today"]);
  await everyone("سجل موظف", [
    `/api/audit?userId=${(await idsOf(`select id from users where role = 'branch_manager' and branch_id = ${USUAL_BRANCH}`))[0]}`,
  ]);
  const numbers = await idsOf(
    "select number as id from shipments where id between 900000 and 900040 order by id",
  );
  await everyone(
    "سجل شحنة",
    numbers.map((number) => `/api/audit?number=${number}`),
    OPEN,
  );
  await everyone("سجل حقل", ["/api/audit?field=fee", "/api/audit?field=cashLimit"]);

  await everyone("ملفات الشحنات", ["/api/shipment-uploads"]);
  await everyone("أماكن التجار", ["/api/merchant-places"]);
  await everyone("أماكن لا تنشئ شحنات", ["/api/merchant-places?lacks=shipments"]);
  const merchants = await idsOf(
    `select id from merchants where branch_id = ${USUAL_BRANCH} order by id limit 10`,
  );
  await one(
    "فرع",
    "عمل تاجر",
    merchants.map((id) => `/api/merchants/${id}/activity`),
  );
  await one("كل الشركة", "دمج تاجرين قبل تنفيذه", [
    `/api/merchants/${merchants[0]}/merge?fromId=${merchants[1]}`,
  ]);
  await one("فرع", "ما يُسأل عنه مع بضاعة تاجر", [
    `/api/shipments/asked?merchantId=${merchants[0]}`,
  ]);
  await one("فرع", "كم أدخل اليوم", ["/api/shipments/entries"]);
  await one("فرع", "البحوث المحفوظة", ["/api/saved-searches"]);
  const delivered = await idsOf(
    `select number as id from shipments where current_branch_id = ${USUAL_BRANCH} and status = 'delivered'
     order by status_changed_at desc limit 20`,
  );
  await one(
    "فرع",
    "هل يُستعاد التسليم",
    delivered.map((n) => `/api/shipments/${n}/take-back`),
  );

  await everyone("المصروفات", ["/api/expenses?from=today-29&to=today"]);
  await everyone("مجموع المصروفات", ["/api/expenses/sums?from=today-29&to=today"]);
  await everyone("المصروفات بيوم دفعها", ["/api/expenses?from=today-29&to=today&by=paid"]);
  await everyone("الصناديق", ["/api/boxes"]);

  await one("كل الشركة", "رسائل الهاتف", ["/api/messages"], PAGE);
  await one("فرع", "رسائل الهاتف", ["/api/messages"], PAGE);
  await everyone("رسائل فشلت", ["/api/messages?status=failed"]);
  await one("كل الشركة", "رسائل رقم", [
    "/api/messages?q=07820000500",
    "/api/messages?q=07700000000",
  ]);
  await one("كل الشركة", "حال الرسائل", ["/api/messages/state"], PAGE);
  await one("كل الشركة", "نصوص الرسائل", ["/api/messages/templates"], PAGE);
  await one("كل الشركة", "هواتف أوقفتها", ["/api/messages/stops?phone=07790000500"], PAGE);
  await everyone("الإعلانات", ["/api/announcements"]);
  await one("كل الشركة", "إعلانات تنتظر", ["/api/announcements/waiting"], PAGE);
  await one("كل الشركة", "عمولات تنتظر", ["/api/partner-commissions/waiting"], PAGE);
}
