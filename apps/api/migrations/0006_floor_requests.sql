CREATE TABLE "floor_requests" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "floor_requests_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"kind" text NOT NULL,
	"origin_branch_id" integer,
	"governorate" text,
	"is_center" boolean,
	"min_fee" bigint NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"prepared_by" uuid NOT NULL,
	"prepared_by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	CONSTRAINT "floor_requests_other_decides" CHECK ("floor_requests"."status" = 'rejected' or "floor_requests"."decided_by" <> "floor_requests"."prepared_by"),
	CONSTRAINT "floor_requests_decided" CHECK (("floor_requests"."status" = 'pending') = ("floor_requests"."decided_at" is null))
);
--> statement-breakpoint
ALTER TABLE "floor_requests" ADD CONSTRAINT "floor_requests_origin_branch_id_branches_id_fk" FOREIGN KEY ("origin_branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "floor_requests" ADD CONSTRAINT "floor_requests_prepared_by_users_id_fk" FOREIGN KEY ("prepared_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "floor_requests" ADD CONSTRAINT "floor_requests_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "floor_requests_one_pending" ON "floor_requests" USING btree ("kind",coalesce("origin_branch_id", 0),coalesce("governorate", ''),coalesce("is_center", false)) WHERE "floor_requests"."status" = 'pending';--> statement-breakpoint

-- أقل سعر من فرع إلى وجهة: حد الفرع، ثم حد كل الفروع. null إذا لم يُحدد حد
create function floor_of(p_origin integer, p_governorate text, p_is_center boolean)
returns bigint language sql stable as $$
  select min_fee from price_floors
  where kind = 'delivery' and governorate = p_governorate and is_center = p_is_center
    and (origin_branch_id is null or origin_branch_id = p_origin)
  order by origin_branch_id nulls last limit 1
$$;
--> statement-breakpoint
alter table floor_requests enable row level security;
--> statement-breakpoint
create policy floor_requests_read on floor_requests for select using ((select app_can('prices.read')));
--> statement-breakpoint
create policy floor_requests_insert on floor_requests for insert with check (
  (select app_can_for_company('prices.write')) and status = 'pending'
  and prepared_by = (select app_user_id())
);
--> statement-breakpoint
create policy floor_requests_decide on floor_requests for update
  using ((select app_can_for_company('prices.write')));
--> statement-breakpoint
grant select, insert, update on floor_requests to dahab_app;
