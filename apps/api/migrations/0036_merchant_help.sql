ALTER TABLE "compensation_steps" ADD COLUMN "member_id" integer;--> statement-breakpoint
ALTER TABLE "ticket_events" ADD COLUMN "member_id" integer;--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN "payout_id" integer;--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN "opened_by_member" integer;--> statement-breakpoint
ALTER TABLE "compensation_steps" ADD CONSTRAINT "compensation_steps_member_id_merchant_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."merchant_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_events" ADD CONSTRAINT "ticket_events_member_id_merchant_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."merchant_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_payout_id_payouts_id_fk" FOREIGN KEY ("payout_id") REFERENCES "public"."payouts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_opened_by_member_merchant_members_id_fk" FOREIGN KEY ("opened_by_member") REFERENCES "public"."merchant_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "compensations_merchant_idx" ON "compensations" USING btree ("merchant_id","id");--> statement-breakpoint
CREATE INDEX "tickets_merchant_idx" ON "tickets" USING btree ("merchant_id","id") WHERE "tickets"."asker" = 'merchant';--> statement-breakpoint

-- ─── طلبات التاجر وتعويضاته من تطبيقه ───
create function app_member_may(p_power text) returns boolean language sql stable as $$
  select coalesce((select m.job = 'owner' or p_power = any (m.powers) from merchant_members m
    where m.id = app_member_id() and m.stopped_at is null), false)
$$;
--> statement-breakpoint
create function app_member_is_owner() returns boolean language sql stable as $$
  select coalesce((select m.job = 'owner' from merchant_members m
    where m.id = app_member_id() and m.stopped_at is null), false)
$$;
--> statement-breakpoint
-- المحاسب يرى الكشوف وأسطرها، لا شحنات المتاجر
create function app_member_sees_shipments() returns boolean language sql stable as $$
  select coalesce((select m.job <> 'accountant' from merchant_members m
    where m.id = app_member_id() and m.stopped_at is null), false)
$$;
--> statement-breakpoint
-- ما فيه مال لمن له صلاحيته، والشكوى لصاحب الحساب ومن كتبها، والباقي لمن يرى شحنته.
-- ما سأل عنه الزبون يبقى بيننا وبينه
create policy tickets_read_own on tickets for select using (
  merchant_id = (select app_merchant_id()) and asker = 'merchant' and case
    when topic in ('payout', 'statement', 'money') then (select app_member_has_money())
    when topic in ('complaint', 'danger', 'account')
      then (select app_member_is_owner()) or opened_by_member = (select app_member_id())
    when shipment_id is null
      then (select app_member_is_owner()) or opened_by_member = (select app_member_id())
    else (select app_member_sees_shipments())
      and exists (select 1 from shipments s where s.id = shipment_id)
  end
);
--> statement-breakpoint
-- عملنا الداخلي على الطلب لا يصل إلى التاجر
drop policy ticket_events_read on ticket_events;
--> statement-breakpoint
create policy ticket_events_read on ticket_events for select using (
  ((select app_merchant_id()) is null or kind in ('opened', 'reply', 'ask', 'solve', 'to_case',
    'to_follow_up', 'case_closed', 'answer', 'confirm', 'reopen', 'silent'))
  and exists (select 1 from tickets t where t.id = ticket_id)
);
--> statement-breakpoint
create policy compensations_read_own on compensations for select using (
  merchant_id = (select app_merchant_id()) and (
    (select app_member_has_money())
    or ((select app_member_may('claims.open'))
      and exists (select 1 from shipments s where s.id = shipment_id))
  )
);
--> statement-breakpoint
drop policy compensation_steps_read on compensation_steps;
--> statement-breakpoint
create policy compensation_steps_read on compensation_steps for select using (
  ((select app_merchant_id()) is null or step <> 'revise')
  and exists (select 1 from compensations c where c.id = compensation_id)
);
