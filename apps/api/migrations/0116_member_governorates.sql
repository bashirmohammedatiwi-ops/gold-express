ALTER TABLE "merchant_members" ADD COLUMN "governorates" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "merchant_members" ADD CONSTRAINT "merchant_members_part_has_limits" CHECK (cardinality("merchant_members"."governorates") = 0
        or ("merchant_members"."job" <> 'owner' and not "merchant_members"."powers" && array['money.use', 'team.manage']));--> statement-breakpoint

-- ===== كُتب باليد =====

-- null: يعمل في كل المحافظات
create function app_member_governorates() returns text[] language sql stable as $$
  select nullif(m.governorates, '{}') from merchant_members m where m.id = app_member_id()
$$;--> statement-breakpoint
alter policy shipments_read_own on shipments using (
  merchant_id = (select app_merchant_id())
  and ((select app_member_sees_all())
    or coalesce(store_id, 0) = any ((select app_member_store_ids())::integer[]))
  and (not (select app_member_only_own()) or created_by_member = (select app_member_id()))
  and ((select app_member_governorates()) is null
    or governorate = any ((select app_member_governorates())::text[]))
);--> statement-breakpoint
alter policy shipments_add_own on shipments with check (
  merchant_id = (select app_merchant_id())
  and created_by_member = (select app_member_id())
  and status = 'new'
  and ((select app_member_sees_all())
    or coalesce(store_id, 0) = any ((select app_member_store_ids())::integer[]))
  and ((select app_member_governorates()) is null
    or governorate = any ((select app_member_governorates())::text[]))
);--> statement-breakpoint
alter policy shipments_change_own on shipments using (
  merchant_id = (select app_merchant_id())
  and status = 'new'
  and ((select app_member_sees_all())
    or coalesce(store_id, 0) = any ((select app_member_store_ids())::integer[]))
) with check (
  merchant_id = (select app_merchant_id()) and status in ('new', 'cancelled')
  and ((select app_member_governorates()) is null
    or governorate = any ((select app_member_governorates())::text[]))
);--> statement-breakpoint
-- في العدد طرود محافظات لا يراها، فلا يؤكده
alter policy handovers_read on handovers using (
  (select app_sees_all()) or branch_id = any ((select app_staff_branches())::integer[])
  or (merchant_id = (select app_merchant_id())
    and ((select app_member_sees_all())
      or coalesce(store_id, 0) = any ((select app_member_store_ids())::integer[]))
    and not (select app_member_only_own()) and (select app_member_governorates()) is null)
);--> statement-breakpoint
alter policy pickups_read on pickups using (
  (select app_sees_all()) or branch_id = any ((select app_staff_branches())::integer[])
  or (merchant_id = (select app_merchant_id())
    and ((select app_member_sees_all())
      or coalesce(store_id, 0) = any ((select app_member_store_ids())::integer[]))
    and not (select app_member_only_own()) and (select app_member_governorates()) is null)
);
