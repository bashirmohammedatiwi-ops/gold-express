CREATE INDEX "shipments_created_idx" ON "shipments" USING btree ("created_at","id");
--> statement-breakpoint
-- حدود أرقام الشحنات المنشأة بين وقتين. يرجع رقمين فقط، ويعمل على الشركة كلها لأن من يرى القليل يبحث طويلاً عن أقربها.
-- الرقم يُعطى أثناء العملية ووقتها وقت بدايتها، فنوسع ساعة من كل جهة ولا تسقط شحنة عند منتصف الليل
create function shipment_ids_between(p_from timestamptz, p_to timestamptz)
  returns table (after bigint, before bigint)
  language sql stable security definer set search_path = public
  as $$ select
    (select id from shipments where created_at < p_from - interval '1 hour'
      order by created_at desc, id desc limit 1),
    (select id from shipments where created_at >= p_to + interval '1 hour'
      order by created_at, id limit 1) $$;
--> statement-breakpoint
revoke all on function shipment_ids_between(timestamptz, timestamptz) from public;
--> statement-breakpoint
grant execute on function shipment_ids_between(timestamptz, timestamptz) to dahab_app;
