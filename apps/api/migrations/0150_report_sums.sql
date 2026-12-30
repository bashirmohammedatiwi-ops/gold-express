CREATE TABLE "entry_days" (
	"kind" text NOT NULL,
	"day" date NOT NULL,
	"branch_id" integer NOT NULL,
	"source" text NOT NULL,
	"user_id" uuid,
	"merchant_id" integer,
	"count" integer NOT NULL,
	"last_id" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "repeat_orders" (
	"shipment_id" bigint PRIMARY KEY NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"previous_id" bigint NOT NULL,
	"previous_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "report_sums" (
	"name" text PRIMARY KEY NOT NULL,
	"until" timestamp with time zone NOT NULL
);
--> statement-breakpoint
DROP INDEX "shipments_phone_idx";--> statement-breakpoint
ALTER TABLE "entry_days" ADD CONSTRAINT "entry_days_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entry_days" ADD CONSTRAINT "entry_days_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entry_days" ADD CONSTRAINT "entry_days_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repeat_orders" ADD CONSTRAINT "repeat_orders_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "entry_days_idx" ON "entry_days" USING btree ("kind","day","branch_id","source","user_id","merchant_id","count","last_id");--> statement-breakpoint
CREATE INDEX "repeat_orders_at_idx" ON "repeat_orders" USING btree ("at","previous_at","shipment_id","previous_id");--> statement-breakpoint
CREATE INDEX "delivery_codes_unused_idx" ON "delivery_codes" USING btree ("expires_at") WHERE "delivery_codes"."used_at" is null;--> statement-breakpoint
CREATE INDEX "shipments_phone_idx" ON "shipments" USING btree ("recipient_phone","merchant_id","created_at","id");
--> statement-breakpoint

--- ─── مكتوب باليد: ما يُحفظ مجموعاً للتقارير ───
alter table report_sums enable row level security;
--> statement-breakpoint
alter table entry_days enable row level security;
--> statement-breakpoint
alter table repeat_orders enable row level security;
--> statement-breakpoint
-- لا يكتب فيها إلا الدوال هنا. ووقت الجمع ورقما شحنتين لا يكشفان شيئاً: الشحنات لها سياستها
create policy report_sums_read on report_sums for select using ((select app_is_staff()));
--> statement-breakpoint
create policy repeat_orders_read on repeat_orders for select using ((select app_is_staff()));
--> statement-breakpoint
-- شروط entry_facts نفسها
create policy entry_days_read on entry_days for select using (
  (select app_may(array['shipments.read'])) and ((select app_sees_all())
    or branch_id = any ((select app_branch_ids())::integer[])));
--> statement-breakpoint
grant select on report_sums, entry_days, repeat_orders to dahab_app;
--> statement-breakpoint

-- ما سبقها لزبون التاجر نفسه، بوقت الإضافة. الجزء من شحنة والطرد الثاني من طلب ليسا طلباً آخر
create function previous_order(p_phone text, p_merchant integer, p_at timestamptz, p_id bigint)
returns table (id bigint, created_at timestamptz) language sql stable parallel safe as $$
  select p.id, p.created_at from shipments p
  where p.recipient_phone = p_phone and p.merchant_id = p_merchant
    and (p.created_at, p.id) < (p_at, p_id)
    and p.split_from_id is null and coalesce(p.parcel_no, 1) = 1
  order by p.created_at desc, p.id desc limit 1
$$;
--> statement-breakpoint

-- يجمع ما انتهى ولم يُجمع بعد. ما بدأ قبل ساعة كُتب أو أُلغي، فلا يظهر بعد الجمع ما كان يجب أن
-- يدخله. ومن توقفت مهمته أياماً يلحق ما فاته
create function sum_reports() returns void language plpgsql security definer
  set search_path = public as $$
declare
  settled constant timestamptz := now() - interval '1 hour';
  today constant timestamptz := date_trunc('day', settled, 'Asia/Baghdad');
  since timestamptz;
begin
  if not coalesce(app_scope() = 'system', false) then
    raise exception 'not allowed';
  end if;
  -- سيرفران معاً: الثاني ينتظر الأول ثم لا يجد شيئاً
  perform pg_advisory_xact_lock(hashtext('report_sums'));

  -- لا يتقدم الوقت بلا شحنات: نظام جديد تُملأ أيامه الماضية بعد أن يبدأ
  since := coalesce((select until from report_sums where name = 'entry_days'), '-infinity');
  if exists (select from shipment_entries where at >= since and at < today) then
    insert into entry_days (kind, day, branch_id, source, user_id, merchant_id, count, last_id)
    select case when grouping(merchant_id) = 1 then 'who' else 'merchant' end,
      (at at time zone 'Asia/Baghdad')::date as day, branch_id, source, user_id, merchant_id,
      count(*), max(shipment_id)
    from shipment_entries where at >= since and at < today
    group by day, branch_id, source, grouping sets (user_id, merchant_id);
    insert into report_sums values ('entry_days', today)
    on conflict (name) do update set until = excluded.until;
  end if;

  since := coalesce((select until from report_sums where name = 'repeat_orders'), '-infinity');
  if exists (select from shipments where created_at >= since and created_at < settled) then
    -- ما بُدّل هاتفه قبل أن يصل دوره كُتب صفه، وهو أصح مما قرأناه هنا
    insert into repeat_orders
    select s.id, s.created_at, previous.id, previous.created_at
    from shipments s
    cross join lateral previous_order(s.recipient_phone, s.merchant_id, s.created_at, s.id) previous
    where s.created_at >= since and s.created_at < settled
      and s.split_from_id is null and coalesce(s.parcel_no, 1) = 1
    on conflict do nothing;
    insert into report_sums values ('repeat_orders', settled)
    on conflict (name) do update set until = excluded.until;
  end if;
end $$;
--> statement-breakpoint
revoke all on function sum_reports from public;
--> statement-breakpoint
grant execute on function sum_reports to dahab_app;
--> statement-breakpoint

-- هاتف صُحح: تتبدل التي قبلها، والتي بعدها عند الزبون الأول وعند الثاني. وإلا نقصت مجموعة منهما
create function note_repeat_order() returns trigger language plpgsql security definer
  set search_path = public as $$
declare
  one record;
begin
  for one in
    select s.id, s.created_at, previous.id as previous_id, previous.created_at as previous_at
    from (
      select new.id as id
      union
      select next.id from (values (old.recipient_phone), (new.recipient_phone)) customer(phone)
      cross join lateral (select n.id from shipments n
        where n.recipient_phone = customer.phone and n.merchant_id = new.merchant_id
          and (n.created_at, n.id) > (new.created_at, new.id)
          and n.split_from_id is null and coalesce(n.parcel_no, 1) = 1
        order by n.created_at, n.id limit 1) next
    ) touched
    join shipments s on s.id = touched.id and s.split_from_id is null and coalesce(s.parcel_no, 1) = 1
    left join lateral previous_order(s.recipient_phone, s.merchant_id, s.created_at, s.id) previous
      on true
  loop
    if one.previous_id is null then
      delete from repeat_orders where shipment_id = one.id;
    else
      insert into repeat_orders values (one.id, one.created_at, one.previous_id, one.previous_at)
      on conflict (shipment_id) do update
        set previous_id = excluded.previous_id, previous_at = excluded.previous_at;
    end if;
  end loop;
  return null;
end $$;
--> statement-breakpoint
create trigger shipments_note_repeat after update of recipient_phone on shipments
  for each row when (old.recipient_phone is distinct from new.recipient_phone)
  execute function note_repeat_order();
--> statement-breakpoint

-- ما مضى يُجمع الآن
select set_config('app.scope', 'system', true);
--> statement-breakpoint
select sum_reports();
--> statement-breakpoint
select set_config('app.scope', '', true);
--> statement-breakpoint

--- ─── السجل كما يراه من يسأل ───
-- شروط audit_read حرفاً حرفاً. بلا security_barrier: شرط البحث دالتنا، ولا يُكتب عليه غيرها
create view audit_entries as
  select id, at, actor_id, actor_name, action, entity_id, entity_label, region_id, branch_id,
    before, after, ip, cover_id
  from audit_log
  where (select app_may(array['audit.read'])) and ((select app_sees_all())
    or branch_id = any ((select app_branch_ids())::integer[])
    or ((select app_scope()) = 'region' and region_id = (select app_region_id())));
--> statement-breakpoint
grant select on audit_entries to dahab_app;
--> statement-breakpoint
-- كلفتها الحقيقية، نحو أربعين جزءاً من مليون من الثانية. كانت القاعدة تظنها رخيصة، فتمشي على
-- السجل من آخره بحثاً عن حقل نادر وتحسبها لكل سطر
alter function audit_terms(text, text, jsonb, jsonb) cost 5000;
--> statement-breakpoint

--- ─── شروط تُسأل مرة لا لكل صف ───
-- app_in_branch(...) على خمسة آلاف طريق ثلث ثانية. هذا شرطها نفسه
alter policy branch_routes_read on branch_routes using (
  (select app_sees_all()) or ((select app_is_staff())
    and (from_branch_id = any ((select app_branch_ids())::integer[])
      or to_branch_id = any ((select app_branch_ids())::integer[]))));
--> statement-breakpoint
-- «هل أرى شحنته؟» في كل سياسة قراءة: لمن له آلاف الطلبات أو في فرعه مئة ألف تغيير كانت القاعدة
-- تقرأ الشحنات كلها قبل أول صف. مع offset 0 تُسأل شحنة كل صف وحدها. نأخذ الشرط كما هو الآن ونزيدها
-- وحدها، فلا يُمحى ما شدّده ترحيل قبله
do $$ declare
  one record;
begin
  for one in
    select tablename, policyname, regexp_replace(qual,
      '(FROM shipments s\s+WHERE \(s\.id = \w+\.shipment_id\))\)', '\1 OFFSET 0)', 'g') as each_row
    from pg_policies
    where schemaname = 'public' and cmd = 'SELECT'
      and qual ~ 'FROM shipments s\s+WHERE \(s\.id = \w+\.shipment_id\)\)'
  loop
    execute format('alter policy %I on %I using (%s)', one.policyname, one.tablename, one.each_row);
  end loop;
end $$;
--> statement-breakpoint

--- ─── أعداد لا تنتظر يوماً ───
-- الدفعات المفتوحة صفر في الليل وآلاف في الصباح، والقاعدة تعيد عدّها بعد أن يتغير عُشر كل ما دُفع
-- منذ البداية. حتى ذلك تظنها قليلة، فتمر عليها كلها مع كل حق لم يُدفع
alter table payouts set (autovacuum_analyze_scale_factor = 0, autovacuum_analyze_threshold = 100);
--> statement-breakpoint

--- ─── ما انتهى نفعه يُحذف ───
-- مهمة التنظيف وحدها، وبشرطه في القاعدة أيضاً: رمز كُتب صحيحاً دليل، وعمل ينتظر وقته لم يُنفذ بعد
grant delete on delivery_codes, automatic_steps, scan_sessions to dahab_app;
--> statement-breakpoint
create policy delivery_codes_forget on delivery_codes for delete
  using ((select app_scope()) = 'system' and used_at is null);
--> statement-breakpoint
create policy automatic_steps_forget on automatic_steps for delete
  using ((select app_scope()) = 'system' and closed_at is not null);
--> statement-breakpoint
create policy scan_sessions_forget on scan_sessions for delete
  using ((select app_scope()) = 'system');
