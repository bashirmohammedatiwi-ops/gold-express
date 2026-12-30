/**
 * القاعدة نفسها تمنع من ليس له السطر، ولو نسي مسار شرطه. هذا الفحص يقرأ فهرس القاعدة: جدول جديد
 * بلا شرط، أو بشرط يفتحه لكل موظف، يفشل هنا حتى يُكتب سببه.
 */
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { actorOf, createWorld, type World } from "./world.ts";

let w: World;
beforeAll(async () => {
  w = await createWorld();
});
afterAll(() => w.close());

/** يقرؤه من لا يعمل في فرع بعينه، وسبب ذلك */
const FOR_ALL: Record<string, string> = {
  areas: "كل فرع يرسل إلى كل المناطق، والتاجر يختار منها",
  assistant_months: "كلفة المساعد كل شهر، لمن يدير النظام وحده",
  assistant_settings: "مفاتيح تشغيل المساعد، لا كلام أحد",
  carrier_days: "أعداد شركة التوصيل في كل محافظة، وكل فرع يختار منها من يسلّمه",
  carrier_statuses: "كلمات كل شركة ومعناها عندنا",
  carriers: "كل فرع يسلّم شركات التوصيل نفسها",
  customer_privacy: "طلب الزبون يسري في الشركة كلها. هاتفه فيه مخفي الوسط، والبقية بصمة",
  floor_requests: "حدود أسعار الشركة لا أسعار تاجر",
  message_stops: "من أوقف الرسائل أوقفها من كل فرع. الشاشة تخفي وسط هاتفه",
  message_templates: "نصوص الرسائل قبل أن يوضع فيها اسم",
  module_switches: "أي قسم يعمل وأين",
  parties: "أسماء أطراف دفتر القيود، لا أرصدتها",
  price_floors: "أقل أجرة تقبلها الشركة",
  price_requests: "أسعار الشركة العامة قبل الموافقة عليها",
  reasons: "أسماء الأسباب في القوائم",
  repeat_orders:
    "فهرس للموظفين يربط معرّفي طلبين وتوقيتيهما بلا هاتف. تقرير المكررة يطابق كل معرّف مع shipment_facts ويطبّق factsInScope ومرشحات الفترة والمكان قبل التجميع",
  report_sums:
    "اسم الملخص وحدّ الزمن الذي بلغته مهمة الجمع على مستوى الشركة. يقرأه الموظفون للفصل بين الملخص والطلبات الأحدث، ولا يحتوي الأعداد نفسها",
  role_scopes: "ما يعمله كل دور، ولا أسماء فيه",
  roles: "ما يعمله كل دور، ولا أسماء فيه",
  score_exclusions: "رقم شحنة لا تُحسب على زبونها، والشحنة نفسها محمية",
  store_entries: "رقم شحنة ووقت دخولها المخزن، والشحنة نفسها محمية",
  training_database: "هل هذه نسخة التدريب",
  urgent_words: "كلمات تجعل التذكرة عاجلة",
};

/** عرض يقرأ جداوله بصلاحية صاحبه، فلا تمنعه شروطها */
const OWN_RIGHTS: Record<string, string> = {
  audit_entries:
    "لتسريع بحث سجل التغييرات بفهرس audit_terms. يفرض العرض نفسه audit.read ونطاق الشركة أو الفروع المسموحة أو إقليم القارئ كما في audit_read، وتكرّر الخدمة التقييد عبر auditInScope",
  branch_directory: "اسم كل فرع وهل يعمل، ليرسل إليه غيره",
  branch_remits: "أيام توريد الفروع بلا مبالغ",
  carrier_portal_parcels: "ما تراه شركة التوصيل من شحنتها، والشرط داخله برقمها",
  entry_facts: "أعداد التقارير، والشرط داخله بمكان من يقرأ",
  open_payouts: "هل للفرع دفعة لم تُسلّم، بلا مبلغ ولا تاجر",
  remit_steps: "أوقات خطوات التوريد بلا مبالغ",
  remits_on_way: "توريد في الطريق ومتى خرج، بلا مبلغ",
  shipment_facts: "أعداد التقارير، والشرط داخله بمكان من يقرأ",
};

const names = async (query: string): Promise<string[]> =>
  (await w.owner.query<{ name: string }>(`${query} order by 1`)).rows.map(({ name }) => name);
const TABLES =
  "pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')";

describe("كل جدول", () => {
  test("شروط السطور تعمل فيه، ولو كان جزءاً من جدول آخر", async () => {
    expect(await names(`select relname as name from ${TABLES} and not relrowsecurity`)).toEqual([]);
  });

  test("له شرط، إلا أجزاء الجداول الكبيرة: لا تُقرأ وحدها أبداً", async () => {
    const without = `select relname as name from ${TABLES}
      and not exists (select from pg_policy where polrelid = c.oid)`;
    expect(await names(`${without} and not relispartition`)).toEqual([]);
    expect(
      await names(`${without} and has_any_column_privilege('dahab_app', c.oid, 'select, update')`),
    ).toEqual([]);
  });

  test("شرطه فيه مكان من يقرأ أو اسمه، أو سبب مكتوب هنا لماذا يراه الجميع", async () => {
    // صلاحية بلا مكان تفتح ما في كل الفروع. إدارة الشركة وحدها عملها في كلها
    const place =
      "app_(in_|branch|region|user_id|merchant_id|carrier_id|staff_|sees|tracking|covering)|EXISTS|_id\\)";
    const wide = await names(
      `select distinct name from (
         select relname as name, pg_get_expr(p.polqual, p.polrelid) as shown
         from pg_policy p join pg_class c on c.oid = p.polrelid where p.polcmd in ('r', '*')
       ) one
       where shown !~ '${place}' and shown !~ 'app_can_for_company'
         and (shown !~ '= ''system''' or shown ~ 'app_(is_staff|may|can)[(]')`,
    );
    const known = new Set(Object.keys(FOR_ALL));
    expect(wide.filter((name) => !known.has(name))).toEqual([]);
    // ما لم يعد مفتوحاً يخرج من القائمة
    expect([...known].filter((name) => !wide.includes(name))).toEqual([]);
  });
});

test("جداول الفهرسة المشتركة لا تحمل غير المعرّفات والتوقيتات واسم الملخص، ولا يكتبها حساب التطبيق", async () => {
  const tables = "('repeat_orders','report_sums')";
  expect(
    await names(`select table_name || '.' || column_name as name from information_schema.columns
    where table_schema='public' and table_name in ${tables}`),
  ).toEqual([
    "repeat_orders.at",
    "repeat_orders.previous_at",
    "repeat_orders.previous_id",
    "repeat_orders.shipment_id",
    "report_sums.name",
    "report_sums.until",
  ]);
  expect(
    await names(`select tablename as name from pg_policies
    where schemaname='public' and tablename in ${tables} and cmd='SELECT' and qual like '%app_is_staff()%'`),
  ).toEqual(["repeat_orders", "report_sums"]);
  expect(
    await names(`select relname as name from ${TABLES} and relname in ${tables}
    and (has_any_column_privilege('dahab_app', c.oid, 'insert,update')
      or has_table_privilege('dahab_app', c.oid, 'delete,truncate'))`),
  ).toEqual([]);
});

test("عرض التدقيق نفسه يحصر سجل الفروع والإقليم ويحجبه عمّن تنقصه الصلاحية", async () => {
  await w.owner.query(
    `insert into audit_log (actor_name, action, entity_label, branch_id, region_id) values
    ('اختبار العرض','holiday.added','basra',$1,null),
    ('اختبار العرض','holiday.added','najaf',$2,null),
    ('اختبار العرض','holiday.added','mosul',$3,null),
    ('اختبار العرض','holiday.added','south',null,$4),
    ('اختبار العرض','holiday.added','north',null,$5)`,
    [w.basra.id, w.najaf.id, w.mosul.id, w.south.id, w.north.id],
  );
  const visible = async (role: string, scope: "branch" | "region" | "company") => {
    const place =
      scope === "branch"
        ? { branchId: w.basra.id }
        : scope === "region"
          ? { regionId: w.south.id }
          : {};
    const { id } = await w.addPerson(role, scope, place);
    return w.db.asActor(actorOf(role, id, { scope, ...place }), async (tx) => {
      const { rows } = await tx.execute<{ entity_label: string }>(
        "select entity_label from audit_entries where actor_name='اختبار العرض' order by entity_label",
      );
      return rows.map((row) => row.entity_label);
    });
  };
  expect(await visible("operations", "branch")).toEqual([]);
  expect(await visible("branch_manager", "branch")).toEqual(["basra"]);
  expect(await visible("region_manager", "region")).toEqual(["basra", "najaf", "south"]);
  expect(await visible("auditor", "company")).toEqual([
    "basra",
    "mosul",
    "najaf",
    "north",
    "south",
  ]);
});

test("كل عرض يقرأ بصلاحية من فتحه، إلا ما كُتب سببه", async () => {
  const own = await names(
    `select relname as name from pg_class where relnamespace = 'public'::regnamespace
       and relkind in ('v', 'm') and not coalesce('security_invoker=true' = any(reloptions), false)`,
  );
  expect(own).toEqual(Object.keys(OWN_RIGHTS));
});

test("كل دالة تعمل بصلاحية صاحبها تعرف أين جداولها، فلا يضع أحد جدولاً باسمها أمامها", async () => {
  const loose = await names(
    `select proname as name from pg_proc where pronamespace = 'public'::regnamespace and prosecdef
       and not exists (select from unnest(proconfig) as one where one like 'search_path=%')`,
  );
  expect(loose).toEqual([]);
});

test("حساب السيرفر لا يملك الجداول ولا يتجاوز شروطها", async () => {
  const { rows } = await w.owner.query(
    `select rolsuper, rolbypassrls, rolcreaterole,
       (select count(*)::int from pg_class where relowner = r.oid) as owns
     from pg_roles r where rolname = 'dahab_app'`,
  );
  expect(rows).toEqual([{ rolsuper: false, rolbypassrls: false, rolcreaterole: false, owns: 0 }]);
});
