/** الشاشات الأساسية: الرئيسية والشحنات والفرع والتجار والأسعار */
import { measure, OPEN, owner, PAGE, signIn } from "./harness.ts";

export async function measureScreens() {
  const company = await signIn("role = 'hq_admin'");
  const region = await signIn("role = 'region_manager'");
  const manager = await signIn("role = 'branch_manager' and branch_id = 100");

  type Sample = { number: string; phone: string; name: string; merchantId: number };
  const { rows: samples } = await owner.query<Sample>(
    `select number, recipient_phone as phone, merchant_name as name,
     merchant_id as "merchantId" from shipments
   where id in (select (random() * (select max(id) from shipments))::bigint from generate_series(1, 80))
     -- أرقام التاجر الكبير وسنوات years مصطنعة
     and number ~ '^[0-9]'`,
  );
  const of = (url: (sample: Sample) => string) => samples.map(url);
  const search = (text: string) => `/api/shipments?q=${encodeURIComponent(text)}`;

  await measure("الرئيسية، كل الشركة", PAGE, company, ["/api/overview"]);
  await measure("الرئيسية، فرع واحد", PAGE, manager, ["/api/overview?branchId=100"]);
  await measure("جدول الفروع", PAGE, company, ["/api/overview/branches"]);
  await measure("مندوبو الفرع", PAGE, manager, ["/api/branches/100/couriers"]);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Baghdad" });
  const { rows: busiest } = await owner.query<{ id: string }>(
    `select holder_user_id as id from shipments where current_branch_id = 100
     and status = 'out_for_delivery' and holder_user_id is not null group by 1 order by count(*) desc limit 5`,
  );
  await measure("جدول مندوبي الفرع", PAGE, manager, ["/api/couriers?branchId=100"]);
  await measure(
    "يوم مندوب",
    OPEN,
    manager,
    busiest.map(({ id }) => `/api/couriers/${id}/day`),
  );
  const courier = await signIn(`id = '${busiest[0]?.id}'`);
  await measure("قائمة المندوب في هاتفه", OPEN, courier, ["/api/courier-app/day"]);
  await measure("توزيع مخزن الفرع", PAGE, manager, [`/api/dispatch?branchId=100&day=${today}`]);
  await measure("تنبيهات الفرع", PAGE, manager, ["/api/branch-alerts?branchId=100"]);
  await measure("عمل المخزن", PAGE, manager, ["/api/store-work?branchId=100"]);
  await measure("أعداد الراجع", PAGE, manager, ["/api/return-counts?branchId=100"]);
  await measure("راجع لم يُسلَّم للتجار", PAGE, manager, [
    "/api/returns?branchId=100&list=to_merchants",
  ]);
  await measure("مسحات الفرع اليوم", PAGE, manager, [
    "/api/scans?branchId=100&from=today&to=today",
  ]);
  await measure("أسباب رفض 30 يوماً", PAGE, manager, [
    "/api/scan-refusals?branchId=100&from=today-29&to=today",
  ]);
  await measure("رحلات الفرع", PAGE, manager, ["/api/trips?branchId=100"]);
  await measure("آخر الشحنات، كل الشركة", PAGE, company, ["/api/shipments"]);
  await measure("آخر الشحنات، فرع واحد", PAGE, manager, ["/api/shipments"]);
  await measure("آخر الشحنات، إقليم", PAGE, region, ["/api/shipments"]);
  await measure(
    "إقليم مع فلتر نادر",
    PAGE,
    region,
    [
      "status=lost",
      "status=returned",
      "needsArea=true",
      `merchantId=${samples[0]?.merchantId}`,
    ].map((filter) => `/api/shipments?${filter}`),
  );
  // لا شحنة له بعد، فلا نمر على شحنات الشركة كلها لنعرف ذلك
  await measure("آخر الشحنات، فرع جديد", PAGE, company, ["/api/shipments?branchId=999999"]);
  await measure("المتأخرة، كل الشركة", PAGE, company, ["/api/shipments?late=true"]);
  await measure("في المخزن، فرع واحد", PAGE, manager, ["/api/shipments?status=at_warehouse"]);
  await measureFilters({
    "كل الشركة": company,
    إقليم: region,
    "أكبر فرع": manager,
    فرع: await signIn("role = 'branch_manager' and branch_id = 101"),
  });
  await measure(
    "بحث برقم الشحنة",
    OPEN,
    company,
    of(({ number }) => search(number)),
  );
  await measure(
    "بحث بالهاتف",
    OPEN,
    company,
    of(({ phone }) => search(phone)),
  );
  await measure(
    "بحث باسم التاجر، كل الشركة",
    OPEN,
    company,
    of(({ name }) => search(name)),
  );
  await measure(
    "بحث باسم التاجر، فرع واحد",
    OPEN,
    manager,
    of(({ name }) => search(name)),
  );
  await measure(
    "فتح شحنة",
    OPEN,
    company,
    of(({ number }) => `/api/shipments/${number}`),
  );
  await measure(
    "إثبات تسليم شحنة",
    OPEN,
    company,
    of(({ number }) => `/api/shipments/${number}/proof`),
  );
  await measure("التجار", PAGE, company, ["/api/merchants"]);
  await measure("ملف تاجر", PAGE, company, ["/api/merchants/1000", "/api/merchants/2000"]);
  const { rows: big } = await owner.query<{ id: number }>(
    "select id from merchants where phone = '07999999999'",
  );
  const bigFile = `/api/merchants/${big[0]?.id}`;
  await measure("ملف تاجر له 876 ألف شحنة", PAGE, company, [bigFile]);
  await measure("ملفه من فرعه", PAGE, manager, [bigFile]);
  await measure("عمل تاجر له 876 ألف شحنة", OPEN, company, [`${bigFile}/activity`]);
  await measure("أماكن لا تنشئ شحنات", PAGE, company, ["/api/merchant-places?lacks=shipments"]);
  await measure(
    "أثر سعر جديد لمحافظة",
    PAGE,
    company,
    ["/api/prices/preview"],
    ["baghdad", "basra", "najaf"].map((governorate) => ({
      priceListId: null,
      originBranchId: null,
      governorate,
      isCenter: true,
      fee: 6000,
    })),
  );
  await measure("الاتفاقات تحت الحد", PAGE, company, ["/api/agreements?show=below_floor"]);
  await measure("أثر اتفاق", PAGE, company, ["/api/agreements/1", "/api/agreements/2"]);
  await measure("سجل التغييرات", PAGE, company, ["/api/audit"]);
  await measure("الفريق", PAGE, company, ["/api/users"]);

  // حدود البحث لكل موظف مرفوعة هنا، حتى نقيس السرعة لا الحد
  await owner.query(
    "update customer_card_settings set user_searches_per_minute = 1e6, merchant_searches_per_day = 1e6",
  );
  await owner.query(
    "insert into module_switches (module, enabled) values ('customers', true) on conflict do nothing",
  );
  const card = "/api/customer-lookups";
  const CARD = 150;
  await measure(
    "بطاقة زبون التاجر نفسه",
    CARD,
    company,
    [card],
    samples.map(({ phone, merchantId }) => ({ merchantId, phone })),
  );
  await measure(
    "بطاقة زبون مسجل عند تاجر آخر",
    CARD,
    company,
    [card],
    samples.map(({ phone, merchantId }) => ({ merchantId: merchantId === 1 ? 2 : 1, phone })),
  );
}

/** فلاتر قائمة الشحنات، كل فلتر بالقائمة ومجموعها، لكل نطاق لأن طريقه إلى الشحنات غير طريق غيره */
async function measureFilters(people: Record<string, string>) {
  const filters = {
    "كل الشحنات": "",
    "سُلّمت أمس": "deliveredFrom=today-1&deliveredTo=today-1",
    "أُضيفت قبل شهر": "createdFrom=today-30&createdTo=today-30",
    "راجعة لم تصل تاجرها": "direction=return&open=true",
    "سبب الفشل": "reason=refused",
    "أربع محاولات": "minAttempts=4",
    "مبلغ كبير": "minAmount=5000000",
    "دخلت مخزن فرع": "passedBranchId=101",
    "دخلت المخزن أمس": "storedFrom=today-1&storedTo=today-1",
    "تحركت أمس": "movedFrom=today-1&movedTo=today-1",
    "مالها عند المندوب": "money=courier",
    "مالها في صندوق الإدارة": "money=company",
    "لم يُدفع للتاجر": "money=owed",
    "دُفع للتاجر": "money=paid",
    // قد لا يكون فيها شيء اليوم، وكل ما لم يُدفع بعدها يُسأل عنها
    "مالها مع شركة توصيل": "money=carrier",
    "مالها في صندوق الفرع": "money=branch",
    "مالها في الطريق إلى الإدارة": "money=to_company",
    "مالها خرج إلى التاجر": "money=to_merchant",
    "مالها موقوف": "money=held",
  };
  for (const [who, cookie] of Object.entries(people)) {
    for (const [name, query] of Object.entries(filters)) {
      await measure(`${name}، ${who}`, PAGE, cookie, [`/api/shipments?${query}`]);
      await measure(`${name}: المجموع، ${who}`, PAGE, cookie, [`/api/shipments/totals?${query}`]);
    }
  }
}
