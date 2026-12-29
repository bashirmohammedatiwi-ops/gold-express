ALTER TABLE "shipments" ADD COLUMN "held_back_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "label_printed_at" timestamp with time zone;--> statement-breakpoint
-- ─── مكتوب باليد ───
-- ملصق طُبع ثم تغير شيء مكتوب عليه ملصق قديم. هنا لا في الكود، لأن الشحنة تتغير من تطبيق التاجر ونظامه وموظفينا
create function forget_label() returns trigger language plpgsql as $$
begin
  new.label_printed_at := null;
  return new;
end $$;
--> statement-breakpoint
create trigger shipments_label_is_old before update on shipments for each row
  when (old.label_printed_at is not null and old.status = 'new'
    and (old.reference, old.recipient_name, old.governorate, old.area_id, old.address,
        old.cod_amount, old.pieces, old.allow_open, old.notes, old.description)
      is distinct from (new.reference, new.recipient_name, new.governorate, new.area_id, new.address,
        new.cod_amount, new.pieces, new.allow_open, new.notes, new.description))
  execute function forget_label();
