-- التنظيف التلقائي ينتظر تغيّر خُمس الجدول، وهو في الجداول المليونية عمل أيام. حتى ذلك الحين تزور
-- قراءات الفهرس الجدول نفسه، وتخطط القاعدة بأعداد قديمة. هذه تُنظف بعد تغيّر واحد من المئة
create function keep_fresh(target regclass) returns void language plpgsql as $$
begin
  execute format('alter table %s set (autovacuum_vacuum_scale_factor = 0.01,
    autovacuum_vacuum_insert_scale_factor = 0.01, autovacuum_analyze_scale_factor = 0.01)', target);
end $$;
--> statement-breakpoint
select keep_fresh('shipments'), keep_fresh('merchant_dues'), keep_fresh('handover_items');
--> statement-breakpoint
select keep_fresh(inhrelid::regclass) from pg_inherits
  where inhparent = any (partitioned_logs()::regclass[]);
--> statement-breakpoint
create or replace function ensure_partitions(from_month date, months integer) returns void
  language plpgsql as $$
declare
  parent text;
  starts date;
  part text;
begin
  foreach parent in array partitioned_logs() loop
    for i in 0..months - 1 loop
      starts := (date_trunc('month', from_month) + make_interval(months => i))::date;
      part := parent || '_' || to_char(starts, 'YYYY_MM');
      if to_regclass(part) is null then
        execute format(
          'create table %I partition of %I for values from (%L) to (%L)', part, parent,
          starts::text || ' 00:00+00', (starts + interval '1 month')::date::text || ' 00:00+00');
        -- القسم لا يُقرأ مباشرة، فالوصول من الجدول الأصلي وحده حيث السياسات
        execute format('alter table %I enable row level security', part);
        perform keep_fresh(part::regclass);
      end if;
    end loop;
  end loop;
end $$;
