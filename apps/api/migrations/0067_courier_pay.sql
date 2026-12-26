-- أجر المندوب في إعداده، ويحدده من يوافق على النقد لا من يوزع الشحنات. فالإدارة ومدير الإقليم
-- يكتبانه وهما لا يوزعان. أي العمودين يكتبه كل منهما تفرضه خدمته
alter policy courier_setups_write on courier_setups using (
  (select app_may(array['couriers.supervise', 'cash.approve']))
  and exists (select 1 from users u where u.id = courier_id)
);
