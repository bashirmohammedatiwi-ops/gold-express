-- لكل تاجر صاحب حساب يدخل. الكلمة لا تُستعمل: القياس يفتح جلسته بنفسه
insert into merchant_people (phone, password_hash) select phone, 'none' from merchants;
insert into merchant_members (merchant_id, person_id, full_name, phone, job, powers, all_stores, discount_per_shipment,
  discount_per_day, joined_at)
select m.id, p.id, m.name, m.phone, 'owner', '{fee.read,amount.approve,claims.open,exports.download,money.use,team.manage}',
  true, 0, 0, now()
from merchants m join merchant_people p using (phone)
where not exists (select from merchant_members o where o.merchant_id = m.id and o.job = 'owner');
update merchant_members o set person_id = p.id, joined_at = now()
from merchant_people p where p.phone = o.phone and o.person_id is null;
