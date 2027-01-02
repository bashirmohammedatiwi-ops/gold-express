-- الرموز مطفأة: جهاز جديد يعرف كلمة صاحب الحساب ينتظر موافقته من جهازه الأول. null يعني أنه يُدخل منه، كما كان كل جهاز.
alter table merchant_devices add column pending text
  constraint merchant_devices_pending check (pending in ('waiting', 'refused'));
