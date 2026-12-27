CREATE TABLE "official_fees" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "official_fees_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"value" numeric(9, 2) NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date,
	CONSTRAINT "official_fees_value_check" CHECK ("official_fees"."value" > 0),
	CONSTRAINT "official_fees_days_check" CHECK ("official_fees"."ends_on" is null or "official_fees"."ends_on" >= "official_fees"."starts_on")
);
--> statement-breakpoint
ALTER TABLE "branch_days" ADD COLUMN "fees" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
-- ما سُلّم قبل هذا العمود
update branch_days d set fees = done.fees
from (
  select (status_changed_at at time zone 'Asia/Baghdad')::date as day,
    current_branch_id as branch_id, sum(fee) as fees
  from shipments where status = 'delivered' group by 1, 2
) done
where d.day = done.day and d.branch_id = done.branch_id;
--> statement-breakpoint
drop function bump_branch_day;
--> statement-breakpoint
create function bump_branch_day(
  p_at timestamptz, p_branch integer, p_created integer, p_out integer, p_delivered integer,
  p_delivered_of_out integer, p_forced integer, p_failed integer, p_returned integer,
  p_collected bigint, p_fees bigint
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not (app_is_staff() or coalesce(app_scope() = 'system', false)) then
    raise exception 'not allowed';
  end if;
  insert into branch_days as d (day, branch_id, created, out_for_delivery, delivered,
    delivered_of_out, forced, failed, returned, collected, fees)
  values ((p_at at time zone 'Asia/Baghdad')::date, p_branch, p_created, p_out, p_delivered,
    p_delivered_of_out, p_forced, p_failed, p_returned, p_collected, p_fees)
  on conflict (day, branch_id) do update set
    created = d.created + excluded.created,
    out_for_delivery = d.out_for_delivery + excluded.out_for_delivery,
    delivered = d.delivered + excluded.delivered,
    delivered_of_out = d.delivered_of_out + excluded.delivered_of_out,
    forced = d.forced + excluded.forced,
    failed = d.failed + excluded.failed,
    returned = d.returned + excluded.returned,
    collected = d.collected + excluded.collected,
    fees = d.fees + excluded.fees;
end $$;
--> statement-breakpoint
revoke all on function bump_branch_day from public;
--> statement-breakpoint
grant execute on function bump_branch_day to dahab_app;
--> statement-breakpoint
alter table official_fees enable row level security;
--> statement-breakpoint
create policy official_fees_read on official_fees for select
  using ((select app_can_for_company('money.read') or app_can_for_company('cash.receive')));
--> statement-breakpoint
create policy official_fees_write on official_fees for all
  using ((select app_can_for_company('prices.write')))
  with check ((select app_can_for_company('prices.write')));
--> statement-breakpoint
grant select, insert, update, delete on official_fees to dahab_app;
