-- زبون من كل عشرين طلب من التاجر نفسه من قبل. وبلا هذا كل زبائن القاعدة يطلبون مرة واحدة
update shipments s set recipient_phone = b.phone, governorate = b.governorate
from (select id, lag(recipient_phone, 3) over his as phone, lag(governorate, 3) over his as governorate
  from shipments where split_from_id is null
  window his as (partition by merchant_id order by created_at, id)) b
where b.id = s.id and s.id % 20 = 7 and b.phone is not null;

-- البيانات كُتبت بعد الهجرات، فلم تجمعها
begin;
select set_config('app.scope', 'system', true);
select sum_reports();
commit;
