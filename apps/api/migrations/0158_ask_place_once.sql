-- «هل هذا الفرع من فروعي؟» كانت دالة تعمل على كل صف تقرؤه القاعدة: مدير إقليم ينتظرها
-- مئتي جزء من الألف ليرى مئتي كيس. الشرط نفسه هنا، لكن فروعه ودوره يُسألان مرة واحدة للاستعلام كله.
do $$ declare one record;
begin
  for one in
    select tablename, policyname, regexp_replace(qual, 'app_in_branch\((\w+)\)',
      '((select app_sees_all()) or ((select app_is_staff())
        and \1 = any ((select app_branch_ids())::integer[])))', 'g') as once
    from pg_policies where schemaname = 'public' and cmd = 'SELECT' and qual ~ 'app_in_branch\('
  loop
    execute format('alter policy %I on %I using (%s)', one.policyname, one.tablename, one.once);
  end loop;
end $$;
