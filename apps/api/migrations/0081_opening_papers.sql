CREATE TABLE "opening_papers" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "opening_papers_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"opening_id" integer NOT NULL,
	"branch_id" integer NOT NULL,
	"merchant_id" integer NOT NULL,
	"number" text NOT NULL,
	"photo_id" integer NOT NULL,
	"hash" text NOT NULL,
	"recorded_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "opening_papers_photo_id_unique" UNIQUE("photo_id"),
	CONSTRAINT "opening_papers_hash_unique" UNIQUE("hash")
);
--> statement-breakpoint
ALTER TABLE "opening_statements" DROP CONSTRAINT "opening_statements_paper_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "opening_statements" DROP CONSTRAINT "opening_statements_paper_photo_id_photos_id_fk";
--> statement-breakpoint
DROP INDEX "opening_statements_photo";--> statement-breakpoint
ALTER TABLE "opening_moves" ADD COLUMN "paper_id" integer;--> statement-breakpoint
ALTER TABLE "opening_statements" ADD COLUMN "paper_id" integer;--> statement-breakpoint
ALTER TABLE "opening_papers" ADD CONSTRAINT "opening_papers_opening_id_openings_id_fk" FOREIGN KEY ("opening_id") REFERENCES "public"."openings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_papers" ADD CONSTRAINT "opening_papers_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_papers" ADD CONSTRAINT "opening_papers_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_papers" ADD CONSTRAINT "opening_papers_photo_id_photos_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."photos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_papers" ADD CONSTRAINT "opening_papers_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "opening_papers_merchant_idx" ON "opening_papers" USING btree ("merchant_id");--> statement-breakpoint
ALTER TABLE "opening_moves" ADD CONSTRAINT "opening_moves_paper_id_opening_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."opening_papers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_statements" ADD CONSTRAINT "opening_statements_paper_id_opening_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."opening_papers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
with kept as (
  insert into opening_papers (opening_id, branch_id, merchant_id, number, photo_id, hash, recorded_by, created_at)
  select s.opening_id, o.branch_id, s.merchant_id, s.paper, p.id, p.hash, s.paper_by, s.answered_at
  from opening_statements s
  join openings o on o.id = s.opening_id
  join photos p on p.id = s.paper_photo_id
  returning id, opening_id, merchant_id
)
update opening_statements s set paper_id = k.id
  from kept k where k.opening_id = s.opening_id and k.merchant_id = s.merchant_id;
--> statement-breakpoint
alter table opening_papers enable row level security;
--> statement-breakpoint
create policy opening_papers_read on opening_papers for select using (
  exists (select 1 from openings o where o.id = opening_id));
--> statement-breakpoint
create policy opening_papers_write on opening_papers for all using ((select app_scope()) = 'system');
--> statement-breakpoint
-- دليل على مال، فلا يتبدل
grant select, insert on opening_papers to dahab_app;
--> statement-breakpoint
drop policy photos_read on photos;
--> statement-breakpoint
create policy photos_read on photos for select using (
  (select app_scope()) = 'system'
  or member_id = (select app_member_id())
  or user_id = (select app_user_id())
  or exists (select 1 from photo_links l where l.photo_id = photos.id)
  or exists (select 1 from shipment_photos sp where sp.photo_id = photos.id)
  or exists (select 1 from opening_papers o where o.photo_id = photos.id)
);
--> statement-breakpoint
ALTER TABLE "opening_statements" DROP COLUMN "paper";--> statement-breakpoint
ALTER TABLE "opening_statements" DROP COLUMN "paper_by";--> statement-breakpoint
ALTER TABLE "opening_statements" DROP COLUMN "paper_photo_id";
