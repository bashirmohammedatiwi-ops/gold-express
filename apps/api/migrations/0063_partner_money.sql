ALTER TABLE "merchant_dues" ADD COLUMN "payee_id" integer;--> statement-breakpoint
ALTER TABLE "merchants" ADD COLUMN "payee_id" integer;--> statement-breakpoint
ALTER TABLE "merchant_dues" ADD CONSTRAINT "merchant_dues_payee_id_partners_merchant_id_fk" FOREIGN KEY ("payee_id") REFERENCES "public"."partners"("merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchants" ADD CONSTRAINT "merchants_payee_id_partners_merchant_id_fk" FOREIGN KEY ("payee_id") REFERENCES "public"."partners"("merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "merchant_dues_payee_idx" ON "merchant_dues" USING btree ("payee_id","id") WHERE "merchant_dues"."payee_id" is not null;--> statement-breakpoint
CREATE INDEX "merchants_payee_idx" ON "merchants" USING btree ("payee_id") WHERE "merchants"."payee_id" is not null;--> statement-breakpoint
-- مال التاجر ومال من يستلم عنه بقفل واحد. قد ينفصل عن شريكه ونحن ننتظر، فنأخذ قفله الجديد أيضاً
create function lock_merchant_money(p_merchant integer) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_key integer;
  v_now integer;
begin
  select coalesce(payee_id, id) into v_key from merchants where id = p_merchant;
  loop
    perform pg_advisory_xact_lock(hashtext('merchant_money'), v_key);
    select coalesce(payee_id, id) into v_now from merchants where id = p_merchant;
    exit when v_now = v_key;
    v_key := v_now;
  end loop;
end $$;
--> statement-breakpoint
revoke all on function lock_merchant_money(integer) from public;
--> statement-breakpoint
grant execute on function lock_merchant_money(integer) to dahab_app;
