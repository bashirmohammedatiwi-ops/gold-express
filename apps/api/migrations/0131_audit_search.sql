-- مكتوب باليد: ما يُبحث عنه داخل سطر السجل. أسماء الحقول التي تغيّرت، وكل رقم شحنة يذكره
create function audit_terms(entity_id text, entity_label text, before jsonb, after jsonb)
returns text[] language sql immutable parallel safe as $$
  select array(
    select jsonb_object_keys(case when jsonb_typeof(before) = 'object' then before else '{}' end)
    union
    select jsonb_object_keys(case when jsonb_typeof(after) = 'object' then after else '{}' end)
    union
    select found[1] from regexp_matches(
      coalesce(entity_id, '') || ' ' || coalesce(entity_label, '')
        || ' ' || coalesce(before ->> 'shipment', '') || ' ' || coalesce(after ->> 'shipment', '')
        || ' ' || coalesce(after ->> 'number', '') || ' ' || coalesce(after ->> 'numbers', ''),
      '\m\d{10,}(?:-R[1-9]\d?)?\M', 'g') found)
$$;--> statement-breakpoint
-- من drizzle-kit
CREATE INDEX "audit_log_action_idx" ON "audit_log" USING btree ("action","at","id");--> statement-breakpoint
CREATE INDEX "audit_log_at_idx" ON "audit_log" USING btree ("at","id");--> statement-breakpoint
CREATE INDEX "audit_log_terms_idx" ON "audit_log" USING gin (audit_terms("entity_id", "entity_label", "before", "after"));