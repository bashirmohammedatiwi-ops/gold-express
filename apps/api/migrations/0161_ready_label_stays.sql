-- الملصق الجاهز ليس عليه إلا الرقم، فلا يقدم إذا تغيّر عنوان الطلب أو مبلغه. كان يُطلب طبعه من جديد بلا سبب.
-- بصلاحية المالك: من يغيّر الشحنة من موظفينا أو من نظام التاجر لا يرى ملصقاته. ولا تكتب الدالة شيئاً غير هذا الصف.
create or replace function forget_label() returns trigger language plpgsql
  security definer set search_path = public as $$
begin
  if not exists (select 1 from merchant_blank_labels where number = new.number) then
    new.label_printed_at := null;
  end if;
  return new;
end $$;
