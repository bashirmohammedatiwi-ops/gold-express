CREATE TABLE "partner_links" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "partner_links_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"partner_id" integer NOT NULL,
	"merchant_id" integer NOT NULL,
	"reference" text NOT NULL,
	"name" text NOT NULL,
	"status" text NOT NULL,
	"key_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	CONSTRAINT "partner_links_key_id_unique" UNIQUE("key_id")
);
--> statement-breakpoint
CREATE TABLE "partners" (
	"merchant_id" integer PRIMARY KEY NOT NULL,
	"pays" text NOT NULL,
	"requests_per_minute" integer NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"stopped_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "merchant_keys" ADD COLUMN "partner_id" integer;--> statement-breakpoint
ALTER TABLE "merchants" ADD COLUMN "partner_id" integer;--> statement-breakpoint
ALTER TABLE "partner_links" ADD CONSTRAINT "partner_links_partner_id_partners_merchant_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."partners"("merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_links" ADD CONSTRAINT "partner_links_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_links" ADD CONSTRAINT "partner_links_key_id_merchant_keys_member_id_fk" FOREIGN KEY ("key_id") REFERENCES "public"."merchant_keys"("member_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partners" ADD CONSTRAINT "partners_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partners" ADD CONSTRAINT "partners_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "partner_links_reference" ON "partner_links" USING btree ("partner_id","reference") WHERE "partner_links"."status" in ('waiting', 'active');--> statement-breakpoint
CREATE UNIQUE INDEX "partner_links_merchant" ON "partner_links" USING btree ("partner_id","merchant_id") WHERE "partner_links"."status" in ('waiting', 'active');--> statement-breakpoint
CREATE INDEX "partner_links_asked_idx" ON "partner_links" USING btree ("merchant_id") WHERE "partner_links"."status" = 'waiting';--> statement-breakpoint
CREATE INDEX "partner_links_partner_idx" ON "partner_links" USING btree ("partner_id","id");--> statement-breakpoint
ALTER TABLE "merchant_keys" ADD CONSTRAINT "merchant_keys_partner_id_partners_merchant_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."partners"("merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchants" ADD CONSTRAINT "merchants_partner_id_partners_merchant_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."partners"("merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "merchants_partner_idx" ON "merchants" USING btree ("partner_id") WHERE "merchants"."partner_id" is not null;
--> statement-breakpoint
alter table partners enable row level security;
--> statement-breakpoint
create policy partners_system on partners for all using ((select app_scope()) = 'system');
--> statement-breakpoint
-- مدير الفرع يرى أن تاجره شريك، ولا يضبطه إلا من له الصلاحية على الشركة كلها
create policy partners_staff_read on partners for select using (
  (select app_is_staff()) and exists (select 1 from merchants m where m.id = merchant_id)
);
--> statement-breakpoint
create policy partners_staff_write on partners for all using (
  (select app_is_staff()) and (select app_can_for_company('partners.write'))
);
--> statement-breakpoint
grant select, insert, update on partners to dahab_app;
--> statement-breakpoint
alter table partner_links enable row level security;
--> statement-breakpoint
create policy partner_links_system on partner_links for all using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy partner_links_staff on partner_links for select using (
  (select app_is_staff()) and exists (select 1 from merchants m where m.id = partner_links.partner_id)
);
--> statement-breakpoint
create policy partner_links_owner on partner_links for select using (
  merchant_id = (select app_merchant_id()) and (select app_member_is_owner())
);
--> statement-breakpoint
grant select, insert, update on partner_links to dahab_app;
--> statement-breakpoint
-- من تصل أحداثهم إلى هذا المفتاح: حسابه، ومفتاح الشريك الحقيقي لكل متاجره يصله ما عند تجاره
create function event_sources(p_key integer) returns table (merchant_id integer)
language sql stable as $$
  select k.merchant_id from merchant_keys k where k.member_id = p_key
  union all
  select l.merchant_id from merchant_keys k
  join merchant_members m on m.id = k.member_id and m.all_stores
  join partners p on p.merchant_id = k.merchant_id and p.stopped_at is null
  join partner_links l on l.partner_id = p.merchant_id and l.status = 'active'
  where k.member_id = p_key and k.mode = 'live' and k.partner_id is null
$$;
--> statement-breakpoint
-- سعر الشريك لمن فتح حساباتهم، بعد ما اتُفق عليه مع التاجر نفسه
create or replace function price_for(
  p_merchant integer, p_store integer, p_list integer, p_origin integer,
  p_area integer, p_at timestamptz, p_trial integer default null
) returns table (fee bigint, source text, agreement_id integer)
language sql stable security definer set search_path = public as $$
  with destination as (select governorate, is_center from areas where id = p_area),
  agreed as (
    select r.fee, a.id as agreement_id,
      case when a.store_id is not null then 1 when a.merchant_id = p_merchant then 2 else 3 end
        as level,
      array[r.area_id is null, r.is_center is null, r.governorate is null,
        r.origin_branch_id is null] as vagueness
    from agreements a
    join agreement_rates r on r.agreement_id = a.id
    cross join destination d
    where a.merchant_id in (p_merchant, (select m.partner_id from merchants m where m.id = p_merchant))
      and (a.store_id is null or a.store_id = p_store)
      and (a.id = p_trial or (
        a.status = 'agreed' and a.starts_at <= p_at and (a.ends_at is null or a.ends_at > p_at)
        and not exists (select 1 from agreements t
          where t.id = p_trial and t.merchant_id = a.merchant_id
            and t.store_id is not distinct from a.store_id)
      ))
      and (r.origin_branch_id is null or r.origin_branch_id = p_origin)
      and (r.area_id is null or r.area_id = p_area)
      and (r.governorate is null or r.governorate = d.governorate)
      and (r.is_center is null or r.is_center = d.is_center)
  ),
  listed as (
    select distinct on (p.price_list_id is null, p.origin_branch_id is null)
      p.fee, case when p.price_list_id is null then 5 else 4 end as level,
      array[p.origin_branch_id is null] as vagueness
    from prices p
    join destination d on d.governorate = p.governorate and d.is_center = p.is_center
    where p.effective_from <= p_at
      and (p.price_list_id is null or p.price_list_id = p_list)
      and (p.origin_branch_id is null or p.origin_branch_id = p_origin)
    order by p.price_list_id is null, p.origin_branch_id is null, p.effective_from desc, p.id desc
  )
  select c.fee, (array['store_agreement', 'merchant_agreement', 'partner_agreement', 'price_list',
      'general'])[c.level],
    c.agreement_id
  from (
    select agreed.fee, agreed.level, agreed.vagueness, agreed.agreement_id from agreed
    union all
    select listed.fee, listed.level, listed.vagueness, null from listed where listed.fee is not null
  ) c
  order by c.level, c.vagueness
  limit 1
$$;
--> statement-breakpoint
-- من لشريكه سعر متفق عليه لا يدفع كغيره
create or replace function fees_to_zone(
  p_governorate text, p_is_center boolean, p_list integer, p_origin integer
) returns table (shipments bigint, total bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not app_can_for_company('prices.write') then raise exception 'not allowed'; end if;
  return query
  with sent as (
    select s.merchant_id, s.store_id, s.origin_branch_id, s.area_id, count(*) as n
    from shipments s
    where s.area_id in (select a.id from areas a
        where a.governorate = p_governorate and a.is_center = p_is_center)
      and s.created_at > now() - interval '30 days'
      and (p_origin is null or s.origin_branch_id = p_origin)
    group by 1, 2, 3, 4
  ),
  deals as (
    select distinct m.id as merchant_id from agreements a
    join merchants m on a.merchant_id in (m.id, m.partner_id)
    where a.status = 'agreed' and (a.ends_at is null or a.ends_at > now())
  ),
  senders as (
    select case when d.merchant_id is not null then s.merchant_id end as merchant,
      case when d.merchant_id is not null then s.store_id end as store,
      m.price_list_id as list, s.origin_branch_id as origin,
      case when d.merchant_id is not null then s.area_id else min(s.area_id) over () end as area,
      s.n
    from sent s
    join merchants m on m.id = s.merchant_id
    left join deals d on d.merchant_id = s.merchant_id
    where p_list is null or m.price_list_id = p_list
  ),
  volume as (
    select merchant, store, list, origin, area, sum(n) as n from senders group by 1, 2, 3, 4, 5
  )
  select coalesce(sum(v.n), 0)::bigint, coalesce(sum(v.n * p.fee), 0)::bigint
  from volume v
  left join lateral
    price_for(v.merchant, v.store, v.list, v.origin, v.area, clock_timestamp()) p on true;
end $$;
