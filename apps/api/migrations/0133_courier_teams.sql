DROP INDEX "handovers_courier_pay_idx";--> statement-breakpoint
ALTER TABLE "courier_setups" ADD COLUMN "main_courier_id" uuid;--> statement-breakpoint
ALTER TABLE "handovers" ADD COLUMN "pay_courier_id" uuid;--> statement-breakpoint
ALTER TABLE "merchant_dues" ADD COLUMN "collected_by" uuid;--> statement-breakpoint
ALTER TABLE "courier_setups" ADD CONSTRAINT "courier_setups_main_courier_id_users_id_fk" FOREIGN KEY ("main_courier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_pay_courier_id_users_id_fk" FOREIGN KEY ("pay_courier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_dues" ADD CONSTRAINT "merchant_dues_collected_by_users_id_fk" FOREIGN KEY ("collected_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "courier_setups_main_idx" ON "courier_setups" USING btree ("main_courier_id") WHERE "courier_setups"."main_courier_id" is not null;--> statement-breakpoint
CREATE INDEX "merchant_dues_collected_idx" ON "merchant_dues" USING btree ("collected_by","id") WHERE "merchant_dues"."collected_by" is not null;--> statement-breakpoint
CREATE INDEX "handovers_courier_pay_idx" ON "handovers" USING btree ("pay_courier_id","ended_at") WHERE "handovers"."courier_pay" > 0;--> statement-breakpoint
ALTER TABLE "courier_setups" ADD CONSTRAINT "courier_setups_not_himself" CHECK ("courier_setups"."main_courier_id" <> "courier_setups"."courier_id");--> statement-breakpoint

-- ===== من هنا بخط اليد =====
alter table merchant_dues add constraint merchant_dues_collected_by check (
  collected_by is null or (courier_id is not null and collected_by <> courier_id));
--> statement-breakpoint
update handovers set pay_courier_id = courier_id where courier_pay > 0;
--> statement-breakpoint
alter table handovers add constraint handovers_pay_courier check (
  courier_pay = 0 or pay_courier_id is not null);
--> statement-breakpoint
-- ولا ينتقل ما استُحق إلى مندوب آخر إذا تغير الرئيسي بعده
drop trigger handovers_keep_pay on handovers;
--> statement-breakpoint
create trigger handovers_keep_pay before update of courier_pay, pay_courier_id on handovers
  for each row when (old.status = 'done' and (
    new.courier_pay is distinct from old.courier_pay
    or new.pay_courier_id is distinct from old.pay_courier_id))
  execute function keep_pickup_pay();
--> statement-breakpoint
-- الرئيسي يعطي من تحته شحنات، فيبدأ يومه بها كما يبدأ إذا أعطاه المخزن
alter policy courier_days_insert on courier_days with check (app_in_branch(branch_id) and (
  (select app_may(array['couriers.witness', 'shipments.store']))
  or courier_id = (select app_user_id())
  or exists (select 1 from courier_setups s
    where s.courier_id = courier_days.courier_id and s.main_courier_id = (select app_user_id()))));
