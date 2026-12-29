CREATE INDEX "merchant_dues_fee_waits_idx" ON "merchant_dues" USING btree ("branch_id") WHERE "merchant_dues"."kind" = 'return_paid' and "merchant_dues"."cash_at" is null and "merchant_dues"."void_at" is null;
--> statement-breakpoint
-- تاجر لا وجود له: كان القفل يقارن فارغاً بفارغ فلا يخرج أبداً
create or replace function lock_merchant_money(p_merchant integer) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_key integer;
  v_now integer;
begin
  select coalesce(payee_id, id) into v_key from merchants where id = p_merchant;
  loop
    perform pg_advisory_xact_lock(hashtext('merchant_money'), v_key);
    select coalesce(payee_id, id) into v_now from merchants where id = p_merchant;
    exit when v_now is not distinct from v_key;
    v_key := v_now;
  end loop;
end $$;
