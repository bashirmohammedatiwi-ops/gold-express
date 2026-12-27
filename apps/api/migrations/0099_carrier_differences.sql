CREATE TABLE "carrier_differences" (
	"carrier_id" integer NOT NULL,
	"day" date NOT NULL,
	"parcel_id" integer NOT NULL,
	"branch_id" integer NOT NULL,
	"number" text NOT NULL,
	"their_number" text NOT NULL,
	"ours" text NOT NULL,
	"theirs" text NOT NULL,
	CONSTRAINT "carrier_differences_carrier_id_day_parcel_id_pk" PRIMARY KEY("carrier_id","day","parcel_id")
);
--> statement-breakpoint
ALTER TABLE "carrier_differences" ADD CONSTRAINT "carrier_differences_carrier_id_carriers_merchant_id_fk" FOREIGN KEY ("carrier_id") REFERENCES "public"."carriers"("merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_differences" ADD CONSTRAINT "carrier_differences_parcel_id_carrier_parcels_id_fk" FOREIGN KEY ("parcel_id") REFERENCES "public"."carrier_parcels"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_differences" ADD CONSTRAINT "carrier_differences_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_checks" DROP COLUMN "differences";
--> statement-breakpoint
alter table carrier_differences enable row level security;
--> statement-breakpoint
create policy carrier_differences_system on carrier_differences for all
  using ((select app_scope()) = 'system');
--> statement-breakpoint
create policy carrier_differences_read on carrier_differences for select using (
  (select app_sees_all()) or branch_id = any ((select app_staff_branches())::integer[])
);
--> statement-breakpoint
grant select, insert on carrier_differences to dahab_app;
--> statement-breakpoint
-- ما تطابق مجموع الشركة كلها، فلا يقرؤه موظف فرع
drop policy carrier_checks_read on carrier_checks;
--> statement-breakpoint
create policy carrier_checks_read on carrier_checks for select using ((select app_sees_all()));
