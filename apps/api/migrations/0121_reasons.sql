CREATE TABLE "automatic_steps" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "automatic_steps_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"shipment_id" bigint NOT NULL,
	"reason_id" integer,
	"action" text NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"outcome" text,
	CONSTRAINT "automatic_steps_closed" CHECK (("automatic_steps"."closed_at" is null) = ("automatic_steps"."outcome" is null))
);
--> statement-breakpoint
CREATE TABLE "reasons" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "reasons_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"kind" text NOT NULL,
	"parent_id" integer,
	"code" text,
	"label" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"is_built_in" boolean DEFAULT false NOT NULL,
	"action" text DEFAULT 'none' NOT NULL,
	"wait_hours" smallint DEFAULT 2 NOT NULL,
	"times" smallint DEFAULT 1 NOT NULL,
	CONSTRAINT "reasons_label" UNIQUE NULLS NOT DISTINCT("kind","parent_id","label"),
	CONSTRAINT "reasons_meaning" CHECK (("reasons"."kind" = 'failure') = ("reasons"."code" is not null))
);
--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "reason_id" integer;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "reason_text" text;--> statement-breakpoint
ALTER TABLE "automatic_steps" ADD CONSTRAINT "automatic_steps_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automatic_steps" ADD CONSTRAINT "automatic_steps_reason_id_reasons_id_fk" FOREIGN KEY ("reason_id") REFERENCES "public"."reasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reasons" ADD CONSTRAINT "reasons_parent_id_reasons_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."reasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "automatic_steps_one_open" ON "automatic_steps" USING btree ("shipment_id") WHERE "automatic_steps"."closed_at" is null;--> statement-breakpoint
CREATE INDEX "automatic_steps_due_idx" ON "automatic_steps" USING btree ("due_at") WHERE "automatic_steps"."closed_at" is null;--> statement-breakpoint
CREATE INDEX "automatic_steps_shipment_idx" ON "automatic_steps" USING btree ("shipment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "reasons_built_in" ON "reasons" USING btree ("code") WHERE "reasons"."is_built_in";--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_reason_id_reasons_id_fk" FOREIGN KEY ("reason_id") REFERENCES "public"."reasons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shipments_reason_id_idx" ON "shipments" USING btree ("reason_id","id") WHERE "shipments"."reason_id" is not null;--> statement-breakpoint

-- ─── مكتوب باليد: يقرؤها كل موظف، وتغيرها الإدارة العامة. والأعمال التلقائية يكتبها النظام وحده ───
alter table reasons enable row level security;
--> statement-breakpoint
create policy reasons_read on reasons for select
  using ((select app_is_staff()) or (select app_scope()) = 'system');
--> statement-breakpoint
create policy reasons_write on reasons for all
  using ((select app_can_for_company('work_rules.write')));
--> statement-breakpoint
alter table automatic_steps enable row level security;
--> statement-breakpoint
create policy automatic_steps_read on automatic_steps for select
  using (exists (select 1 from shipments s where s.id = shipment_id));
--> statement-breakpoint
create policy automatic_steps_add on automatic_steps for insert
  with check ((select app_scope()) = 'system');
--> statement-breakpoint
create policy automatic_steps_change on automatic_steps for update
  using ((select app_scope()) = 'system');
--> statement-breakpoint
grant select, insert, update on reasons, automatic_steps to dahab_app;
--> statement-breakpoint

-- الشاهد يسجل نتيجة الزيارة بسببها
create or replace function guard_shipment_custody() returns trigger language plpgsql as $$
declare
  custody constant text[] := array['attempts', 'listed_at', 'not_reached_at', 'not_reached_days',
    'kept_at', 'shown_at', 'keep_extended_at', 'return_decided_at', 'attempt_failed_at', 'address_failed_at',
    'failure_reason', 'reason_id', 'reason_text', 'postponed_to', 'postponed_days', 'off_hours_at',
    'planned_courier_id'];
begin
  if app_scope() is null or app_merchant_id() is not null or app_may(array['shipments.write', 'shipments.cancel', 'shipments.carry',
    'shipments.store', 'shipments.follow_up', 'shipments.resolve', 'shipments.force_deliver'])
  then return new; end if;
  if to_jsonb(old) - custody is distinct from to_jsonb(new) - custody then
    raise exception 'not allowed to change shipment %', old.number;
  end if;
  return new;
end $$;
--> statement-breakpoint

-- الأسباب كما كانت في الكود، وبعدها ما كان المندوب يكتبه في ملاحظة التأجيل
insert into reasons (kind, code, label, is_built_in) values
  ('failure', 'no_answer', 'لا يرد', true),
  ('failure', 'phone_off', 'الهاتف لا يعمل', true),
  ('failure', 'wrong_number', 'رقم خطأ', true),
  ('failure', 'refused', 'رفض الطلب', true),
  ('failure', 'unsuitable_product', 'المنتج غير مناسب', true),
  ('failure', 'damaged_or_missing', 'تالفة أو ناقصة', true),
  ('failure', 'wrong_content', 'المحتوى غير المطلوب', true),
  ('failure', 'price_difference', 'اختلاف السعر', true),
  ('failure', 'address_problem', 'مشكلة عنوان', true),
  ('failure', 'not_available', 'غير متواجد', true),
  ('failure', 'courier_problem', 'مشكلة مع المندوب', true),
  ('failure', 'stopped_by_merchant', 'أوقفها التاجر', true),
  ('failure', 'no_code', 'لم يصل رمز التسليم', true),
  ('postpone', null, 'يريد وقتاً آخر', false),
  ('postpone', null, 'خارج المدينة', false),
  ('postpone', null, 'المبلغ غير جاهز', false);
--> statement-breakpoint
-- ما فشل قبل اليوم يُبحث عنه بسببه كما يُبحث عما يفشل بعده
update shipments s set reason_id = r.id, reason_text = r.label
  from reasons r where r.is_built_in and r.code = s.failure_reason;
