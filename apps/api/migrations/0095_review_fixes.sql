ALTER TABLE "assistant_messages" ADD COLUMN "is_unanswered" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
-- حد الكلفة وما يُرد عليه تلقائياً للشركة وحدها
drop policy assistant_settings_read on assistant_settings;
--> statement-breakpoint
create policy assistant_settings_read on assistant_settings for select
  using ((select app_scope()) = 'system' or (select app_is_staff()));
--> statement-breakpoint
-- شحنة في فرع خارج نطاق الموظف: يُكتب ما فعله في سجل مكانه هو، لأن audit_append لا تقبل غيره
create function app_log_branch(p_branch integer) returns integer language sql stable
  as $$ select case when app_is_staff() and not app_in_branch(p_branch)
    then app_branch_id() else p_branch end $$;
--> statement-breakpoint
insert into urgent_words (word) values
  ('هدد'), ('يهدد'), ('سكين'), ('ضرب'), ('مسدس'), ('مخترق'), ('اختراق')
  on conflict do nothing;
