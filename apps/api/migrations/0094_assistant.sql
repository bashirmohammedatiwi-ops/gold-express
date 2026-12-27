CREATE TABLE "assistant_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"message_id" integer,
	"ticket_id" integer,
	"merchant_id" integer NOT NULL,
	"shipment_id" bigint NOT NULL,
	"kind" text NOT NULL,
	"before" text,
	"after" text,
	"way" text NOT NULL,
	"why" text,
	"state" text DEFAULT 'proposed' NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_changes_one_place" CHECK (num_nonnulls("assistant_changes"."message_id", "assistant_changes"."ticket_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "assistant_chats" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "assistant_chats_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"member_id" integer NOT NULL,
	"merchant_id" integer NOT NULL,
	"last_at" timestamp with time zone DEFAULT now() NOT NULL,
	"is_right" boolean,
	"review_note" text,
	"reviewed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "assistant_messages" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "assistant_messages_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"chat_id" integer NOT NULL,
	"request_id" uuid,
	"is_mine" boolean NOT NULL,
	"text" text NOT NULL,
	"facts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_messages_request" UNIQUE("request_id")
);
--> statement-breakpoint
CREATE TABLE "assistant_months" (
	"month" date PRIMARY KEY NOT NULL,
	"spent_micros" bigint DEFAULT 0 NOT NULL,
	"chats" integer DEFAULT 0 NOT NULL,
	"tickets" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assistant_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"cap_usd" integer DEFAULT 400 NOT NULL,
	"stopped_kinds" text[] DEFAULT '{}' NOT NULL,
	"automatic_topics" text[] DEFAULT '{}' NOT NULL,
	CONSTRAINT "assistant_settings_one_row" CHECK ("assistant_settings"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "ticket_readings" (
	"ticket_id" integer PRIMARY KEY NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"summary" text,
	"next_step" text,
	"topic" text,
	"priority" text,
	"reply" text,
	"sent" text,
	"verdict" text,
	"verdict_note" text,
	"judged_by" uuid,
	"judged_at" timestamp with time zone,
	"is_right" boolean,
	"review_note" text,
	"reviewed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "shipment_changes" ADD COLUMN "by_assistant" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "assistant_changes" ADD CONSTRAINT "assistant_changes_message_id_assistant_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."assistant_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_changes" ADD CONSTRAINT "assistant_changes_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_changes" ADD CONSTRAINT "assistant_changes_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_changes" ADD CONSTRAINT "assistant_changes_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_chats" ADD CONSTRAINT "assistant_chats_member_id_merchant_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."merchant_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_chats" ADD CONSTRAINT "assistant_chats_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_messages" ADD CONSTRAINT "assistant_messages_chat_id_assistant_chats_id_fk" FOREIGN KEY ("chat_id") REFERENCES "public"."assistant_chats"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_readings" ADD CONSTRAINT "ticket_readings_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_readings" ADD CONSTRAINT "ticket_readings_judged_by_users_id_fk" FOREIGN KEY ("judged_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assistant_changes_message_idx" ON "assistant_changes" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "assistant_changes_ticket_idx" ON "assistant_changes" USING btree ("ticket_id");--> statement-breakpoint
CREATE INDEX "assistant_chats_member_idx" ON "assistant_chats" USING btree ("member_id","last_at");--> statement-breakpoint
CREATE INDEX "assistant_chats_last_idx" ON "assistant_chats" USING btree ("last_at");--> statement-breakpoint
CREATE INDEX "assistant_messages_chat_idx" ON "assistant_messages" USING btree ("chat_id","id");--> statement-breakpoint
CREATE INDEX "ticket_readings_topic_idx" ON "ticket_readings" USING btree ("topic","judged_at");--> statement-breakpoint
CREATE INDEX "ticket_readings_at_idx" ON "ticket_readings" USING btree ("at");--> statement-breakpoint
insert into assistant_settings default values;
--> statement-breakpoint
alter table assistant_settings enable row level security;
--> statement-breakpoint
create policy assistant_settings_read on assistant_settings for select using (true);
--> statement-breakpoint
create policy assistant_settings_write on assistant_settings for update
  using ((select app_may(array['system.manage'])));
--> statement-breakpoint
alter table assistant_months enable row level security;
--> statement-breakpoint
-- يكتبها السيرفر بعد كل جواب بصلاحية النظام
create policy assistant_months_all on assistant_months for all
  using ((select app_scope()) = 'system' or (select app_may(array['system.manage'])));
--> statement-breakpoint
alter table assistant_chats enable row level security;
--> statement-breakpoint
-- لصاحبها وحده من فريقه، ولمن يراجع عينة الأسبوع في الإدارة
create policy assistant_chats_all on assistant_chats for all using (
  member_id = (select app_member_id())
  or (select app_can_for_company('tickets.work'))
) with check (
  (member_id = (select app_member_id()) and merchant_id = (select app_merchant_id()))
  or (select app_can_for_company('tickets.work'))
);
--> statement-breakpoint
alter table assistant_messages enable row level security;
--> statement-breakpoint
create policy assistant_messages_all on assistant_messages for all
  using (exists (select 1 from assistant_chats c where c.id = chat_id));
--> statement-breakpoint
alter table assistant_changes enable row level security;
--> statement-breakpoint
create policy assistant_changes_all on assistant_changes for all using (
  (message_id is not null and exists (select 1 from assistant_messages m where m.id = message_id))
  or (ticket_id is not null and exists (select 1 from tickets t where t.id = ticket_id))
);
--> statement-breakpoint
alter table ticket_readings enable row level security;
--> statement-breakpoint
create policy ticket_readings_all on ticket_readings for all using (
  (select app_scope()) = 'system'
  or ((select app_member_id()) is null and exists (select 1 from tickets t where t.id = ticket_id))
);
--> statement-breakpoint
grant select, insert, update, delete on assistant_settings, assistant_months, assistant_chats,
  assistant_messages, assistant_changes, ticket_readings to dahab_app;
--> statement-breakpoint
-- جواب المساعد كلام لصاحب الطلب
drop policy ticket_events_read on ticket_events;
--> statement-breakpoint
create policy ticket_events_read on ticket_events for select using (
  ((select app_merchant_id()) is null or kind in ('opened', 'reply', 'ask', 'solve', 'assistant',
    'to_case', 'to_follow_up', 'case_closed', 'answer', 'confirm', 'reopen', 'silent'))
  and exists (select 1 from tickets t where t.id = ticket_id)
);

--> statement-breakpoint
create or replace function tell_ticket() returns trigger language plpgsql security definer
  set search_path = public as $$
declare
  about record;
  what text := case new.kind
    when 'assistant' then 'solved'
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
    -- كلام المساعد جواب، أو تغيير ينتظر تأكيد صاحبه
    if new.kind = 'assistant' and about.status <> 'solved' then what := 'asked'; end if;
    perform tell_merchant(about.merchant_id, about.store_id, 'live', 'case.updated',
      jsonb_build_object('id', about.id, 'change', what, 'status', about.status,
        'number', about.number, 'reference', about.reference));
  end if;
  return null;
end $$;
