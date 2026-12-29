ALTER TABLE "courier_setups" ADD COLUMN "rates" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "courier_setups" ADD COLUMN "pickup_pay" bigint;--> statement-breakpoint
ALTER TABLE "courier_setups" ADD COLUMN "salary" bigint;--> statement-breakpoint
ALTER TABLE "handovers" ADD COLUMN "courier_pay" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "work_rules" ADD COLUMN "courier_rates" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
CREATE INDEX "handovers_courier_pay_idx" ON "handovers" USING btree ("courier_id","ended_at") WHERE "handovers"."courier_pay" > 0;
--> statement-breakpoint

-- ===== من هنا بخط اليد =====
-- الأسطر نفسها تُفحص عند الكتابة (shared/courier-pay.ts)، وهنا أنها قائمة ومبالغها أعداد صحيحة لا تنقص عن صفر
alter table courier_setups add constraint courier_setups_pay_amounts check (
  jsonb_typeof(rates) = 'array' and coalesce(pickup_pay, 0) >= 0 and coalesce(salary, 1) > 0
  and not jsonb_path_exists(rates, '$[*].fee ? (@ < 0 || @ != @.floor())'));
--> statement-breakpoint
alter table work_rules add constraint work_rules_courier_rates check (
  jsonb_typeof(courier_rates) = 'array'
  and not jsonb_path_exists(courier_rates, '$[*].fee ? (@ < 0 || @ != @.floor())'));
--> statement-breakpoint
-- ما استُحق عن استلام انتهى لا يتغير بتغيير الأرقام بعده
create function keep_pickup_pay() returns trigger language plpgsql as $$
begin
  raise exception 'pay for pickup % is already earned', old.id using errcode = 'check_violation';
end $$;
--> statement-breakpoint
create trigger handovers_keep_pay before update of courier_pay on handovers for each row
  when (old.status = 'done' and new.courier_pay is distinct from old.courier_pay)
  execute function keep_pickup_pay();
