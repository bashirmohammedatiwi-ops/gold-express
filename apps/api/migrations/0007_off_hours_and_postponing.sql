ALTER TABLE "shipments" ADD COLUMN "postponed_days" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "off_hours_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "shipments_off_hours_idx" ON "shipments" USING btree ("current_branch_id","off_hours_at") WHERE "shipments"."off_hours_at" is not null;
--> statement-breakpoint

-- من يشهد على المندوب أو يشرف عليه يكتب نتائجه وحدها، ومنها أيام التأجيل وتوضيح التسليم خارج الدوام
create or replace function guard_shipment_custody() returns trigger language plpgsql as $$
declare
  custody constant text[] := array['attempts', 'listed_at', 'not_reached_at', 'not_reached_days',
    'kept_at', 'keep_extended_at', 'return_decided_at', 'attempt_failed_at', 'address_failed_at',
    'failure_reason', 'postponed_to', 'postponed_days', 'off_hours_at', 'planned_courier_id'];
begin
  if app_scope() is null or app_may(array['shipments.write', 'shipments.cancel', 'shipments.carry',
    'shipments.store', 'shipments.follow_up', 'shipments.resolve', 'shipments.force_deliver'])
  then return new; end if;
  if to_jsonb(old) - custody is distinct from to_jsonb(new) - custody then
    raise exception 'not allowed to change shipment %', old.number;
  end if;
  return new;
end $$;
