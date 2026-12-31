CREATE INDEX "blank_label_latest" ON "merchant_blank_labels" USING btree ("issued_by","created_at","batch");--> statement-breakpoint

-- «هل هذا الفرع من فروعي؟» و«هل هذا المتجر من متاجري؟» دالة كانت تعمل على كل صف تقرؤه القاعدة: مدير إقليم
-- ينتظر مئتي جزء من الألف ليرى مئتي كيس، وتاجر أربعمئة ليرى آخر ملصقاته. الشرط نفسه هنا، لكن فروعه
-- ومتاجره ودوره تُسأل مرة واحدة للاستعلام كله.
do $$ declare one record;
begin
  for one in
    select tablename, policyname, regexp_replace(regexp_replace(regexp_replace(qual,
      'app_in_branch\((\w+)\)',
      '((select app_sees_all()) or ((select app_is_staff())
        and \1 = any ((select app_branch_ids())::integer[])))', 'g'),
      'app_preset_scope\(merchant_id, store_id\)',
      '(merchant_id = (select app_merchant_id()) and ((select app_member_sees_all())
        or coalesce(store_id, 0) = any ((select app_member_store_ids())::integer[])))', 'g'),
      '(?<!SELECT )(app_can_for_company\([^)]*\))', '(select \1)', 'g') as once
    from pg_policies where schemaname = 'public' and cmd = 'SELECT'
      and qual ~ 'app_in_branch\(|app_preset_scope\(|(?<!SELECT )app_can_for_company\('
  loop
    execute format('alter policy %I on %I using (%s)', one.policyname, one.tablename, one.once);
  end loop;
end $$;--> statement-breakpoint

-- والعكس في «هل أرى قضيته؟»: كانت القاعدة تقرأ كل قضية يراها القارئ لتجيب عن خمسين تعويضاً: 270 م.ث للإدارة.
-- offset 0 يجعلها تُسأل عن كل صف وحده، كما في الشحنات.
do $$ declare one record;
begin
  for one in
    select tablename, policyname, regexp_replace(qual, '(c\.id = \w+\.case_id\))', '\1 offset 0', 'g') as alone
    from pg_policies where schemaname = 'public' and cmd = 'SELECT' and qual ~ 'c\.id = \w+\.case_id\)\)'
  loop
    execute format('alter policy %I on %I using (%s)', one.policyname, one.tablename, one.alone);
  end loop;
end $$;
