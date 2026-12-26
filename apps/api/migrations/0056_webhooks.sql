CREATE TABLE "api_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "api_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"xact" "xid8" DEFAULT pg_current_xact_id() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"merchant_id" integer NOT NULL,
	"store_id" integer,
	"mode" text NOT NULL,
	"type" text NOT NULL,
	"data" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "webhook_deliveries" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "webhook_deliveries_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"key_id" integer NOT NULL,
	"event_id" bigint NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"next_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	"http_status" smallint,
	"error" text,
	"ms" integer
);
--> statement-breakpoint
CREATE TABLE "webhooks" (
	"key_id" integer PRIMARY KEY NOT NULL,
	"url" text NOT NULL,
	"secret" text NOT NULL,
	"old_secret" text,
	"old_ends_at" timestamp with time zone,
	"powers" text[] NOT NULL,
	"cursor_xact" "xid8" NOT NULL,
	"cursor_id" bigint DEFAULT 0 NOT NULL,
	"last_ok_at" timestamp with time zone,
	"failures" integer DEFAULT 0 NOT NULL,
	"failing_since" timestamp with time zone,
	"wait_until" timestamp with time zone,
	"paused_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "api_events" ADD CONSTRAINT "api_events_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "api_events" ADD CONSTRAINT "api_events_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_key_id_webhooks_key_id_fk" FOREIGN KEY ("key_id") REFERENCES "public"."webhooks"("key_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_event_id_api_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."api_events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhooks" ADD CONSTRAINT "webhooks_key_id_merchant_keys_member_id_fk" FOREIGN KEY ("key_id") REFERENCES "public"."merchant_keys"("member_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "api_events_read_idx" ON "api_events" USING btree ("merchant_id","xact","id");--> statement-breakpoint
CREATE INDEX "api_events_at_idx" ON "api_events" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "webhook_deliveries_due_idx" ON "webhook_deliveries" USING btree ("key_id","next_at","id") WHERE "webhook_deliveries"."status" = 'waiting';--> statement-breakpoint
CREATE INDEX "webhook_deliveries_log_idx" ON "webhook_deliveries" USING btree ("key_id","id");--> statement-breakpoint
CREATE INDEX "webhook_deliveries_event_idx" ON "webhook_deliveries" USING btree ("event_id");--> statement-breakpoint

-- ─── ما نخبر به نظام التاجر ───
-- من هنا وحده يُكتب حدث، ولا يُكتب لمن لا مفتاح له. من غيّر الصف قد لا يرى التاجر، فتعمل بصلاحية المالك
create function tell_merchant(
  p_merchant integer, p_store integer, p_mode text, p_type text, p_data jsonb
) returns void language sql security definer set search_path = public as $$
  insert into api_events (merchant_id, store_id, mode, type, data)
  select p_merchant, p_store, p_mode, p_type, p_data
  where exists (select 1 from merchant_keys k join merchant_members m on m.id = k.member_id
    where k.merchant_id = p_merchant and k.mode = p_mode and m.stopped_at is null)
$$;
--> statement-breakpoint

-- الشحنة يخبر عنها قسم الواجهة عند كل حركة. وما بعدها يتغير حاله من أكثر من قسم ومهمة،
-- فتخبر عنه القاعدة عند تغيّر الصف، ولا يُنسى طريق منها
create function tell_payout() returns trigger language plpgsql security definer
  set search_path = public as $$
begin
  if new.status in ('approved', 'paid') and new.status is distinct from old.status then
    perform tell_merchant(new.merchant_id, null, 'live',
      case new.status when 'paid' then 'statement.paid' else 'statement.ready' end,
      jsonb_build_object('id', new.id, 'amount', new.amount));
  end if;
  return null;
end $$;
--> statement-breakpoint
create trigger payouts_tell after update of status on payouts
  for each row execute function tell_payout();
--> statement-breakpoint
create function tell_compensation() returns trigger language plpgsql security definer
  set search_path = public as $$
declare
  about record;
begin
  if new.status in ('approved', 'rejected', 'paid', 'taken_back')
    and new.status is distinct from old.status then
    select number, reference, store_id into about from shipments where id = new.shipment_id;
    perform tell_merchant(new.merchant_id, about.store_id, 'live', 'compensation.decided',
      jsonb_build_object('id', new.id, 'status', new.status, 'amount', new.amount,
        'number', about.number, 'reference', about.reference));
  end if;
  return null;
end $$;
--> statement-breakpoint
create trigger compensations_tell after update of status on compensations
  for each row execute function tell_compensation();
--> statement-breakpoint
create function tell_amount_request() returns trigger language plpgsql security definer
  set search_path = public as $$
declare
  about record;
begin
  -- ما طلبه التاجر بنفسه لا ينتظر جوابه، والاتفاق الذي أُلغي لاحقاً يصله بتغيّر مبلغ الشحنة
  if new.asked_by is null or (tg_op = 'INSERT' and new.status <> 'waiting')
    or (tg_op = 'UPDATE' and (old.status <> 'waiting' or new.status = 'waiting')) then
    return null;
  end if;
  select merchant_id, number, reference, store_id into about
    from shipments where id = new.shipment_id;
  perform tell_merchant(about.merchant_id, about.store_id, 'live',
    case tg_op when 'INSERT' then 'approval.requested' else 'approval.ended' end,
    jsonb_build_object('id', new.id, 'status', new.status, 'number', about.number,
      'reference', about.reference, 'cod_amount', new.before, 'new_amount', new.after,
      'answer_by', new.due_at));
  return null;
end $$;
--> statement-breakpoint
create trigger amount_requests_tell after insert or update of status on amount_requests
  for each row execute function tell_amount_request();
--> statement-breakpoint
create function tell_ticket() returns trigger language plpgsql security definer
  set search_path = public as $$
declare
  about record;
  what text := case new.kind
    when 'reply' then 'replied' when 'ask' then 'asked' when 'solve' then 'solved'
    when 'to_case' then 'in_review' when 'to_follow_up' then 'in_review'
    when 'case_closed' then 'reviewed' when 'reopen' then 'reopened'
    when 'confirm' then 'closed' when 'silent' then 'closed' end;
begin
  if what is null then return null; end if;
  select t.id, t.merchant_id, t.status, s.number, s.reference, s.store_id into about
    from tickets t join shipments s on s.id = t.shipment_id
    where t.id = new.ticket_id and t.asker = 'merchant'
      and t.topic not in ('payout', 'statement', 'money', 'complaint', 'danger', 'account');
  if found then
    perform tell_merchant(about.merchant_id, about.store_id, 'live', 'case.updated',
      jsonb_build_object('id', about.id, 'change', what, 'status', about.status,
        'number', about.number, 'reference', about.reference));
  end if;
  return null;
end $$;
--> statement-breakpoint
create trigger ticket_events_tell after insert on ticket_events
  for each row execute function tell_ticket();
--> statement-breakpoint
create function tell_pickup_check() returns trigger language plpgsql security definer
  set search_path = public as $$
declare
  about record;
begin
  if new.kind = 'value' and new.answer in ('agreed', 'refused')
    and new.answer is distinct from old.answer then
    select merchant_id, number, reference, store_id, status into about
      from shipments where id = new.shipment_id;
    perform tell_merchant(about.merchant_id, about.store_id, 'live',
      case new.answer when 'agreed' then 'shipment.approved' else 'shipment.rejected' end,
      jsonb_build_object('number', about.number, 'reference', about.reference,
        'store_id', about.store_id, 'status', about.status));
  end if;
  return null;
end $$;
--> statement-breakpoint
create trigger pickup_checks_tell after update of answer on pickup_checks
  for each row execute function tell_pickup_check();
--> statement-breakpoint

alter table api_events enable row level security;
--> statement-breakpoint
create policy api_events_system on api_events for all using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy api_events_own on api_events for select using (
  merchant_id = (select app_merchant_id())
  and ((select app_member_sees_all())
    or store_id = any ((select app_member_store_ids())::integer[]))
);
--> statement-breakpoint
grant select, insert, delete on api_events to dahab_app;
--> statement-breakpoint
alter table webhooks enable row level security;
--> statement-breakpoint
create policy webhooks_system on webhooks for all using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy webhooks_owner on webhooks for all using (
  (select app_member_is_owner())
  and exists (select 1 from merchant_keys k where k.member_id = key_id)
);
--> statement-breakpoint
grant select, insert, update, delete on webhooks to dahab_app;
--> statement-breakpoint
alter table webhook_deliveries enable row level security;
--> statement-breakpoint
create policy webhook_deliveries_system on webhook_deliveries for all
  using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy webhook_deliveries_owner on webhook_deliveries for select using (
  (select app_member_is_owner())
  and exists (select 1 from merchant_keys k where k.member_id = key_id)
);
--> statement-breakpoint
grant select, insert, update, delete on webhook_deliveries to dahab_app;
