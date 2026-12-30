CREATE TABLE "merchant_order_templates" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "merchant_order_templates_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"merchant_id" integer NOT NULL,
	"store_id" integer,
	"name" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"member_id" integer NOT NULL,
	"description" text,
	"pieces" smallint NOT NULL,
	"cod_amount" bigint NOT NULL,
	"fragile" boolean NOT NULL,
	"parcel_size" text,
	"channel_id" integer,
	CONSTRAINT "order_template_size" CHECK ("merchant_order_templates"."parcel_size" in ('small','medium','large')),
	CONSTRAINT "order_template_pieces" CHECK ("merchant_order_templates"."pieces" between 1 and 999),
	CONSTRAINT "order_template_amount" CHECK ("merchant_order_templates"."cod_amount" = 0 or ("merchant_order_templates"."cod_amount" between 1000 and 1000000000 and "merchant_order_templates"."cod_amount" % 250 = 0))
);
--> statement-breakpoint
CREATE TABLE "merchant_sales_channels" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "merchant_sales_channels_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"merchant_id" integer NOT NULL,
	"store_id" integer,
	"name" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sales_channel_merchant" UNIQUE("id","merchant_id")
);
--> statement-breakpoint
ALTER TABLE "merchant_order_templates" ADD CONSTRAINT "merchant_order_templates_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_order_templates" ADD CONSTRAINT "order_template_store" FOREIGN KEY ("store_id","merchant_id") REFERENCES "public"."stores"("id","merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_order_templates" ADD CONSTRAINT "order_template_member" FOREIGN KEY ("member_id","merchant_id") REFERENCES "public"."merchant_members"("id","merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_order_templates" ADD CONSTRAINT "order_template_channel" FOREIGN KEY ("channel_id","merchant_id") REFERENCES "public"."merchant_sales_channels"("id","merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_sales_channels" ADD CONSTRAINT "merchant_sales_channels_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_sales_channels" ADD CONSTRAINT "sales_channel_store" FOREIGN KEY ("store_id","merchant_id") REFERENCES "public"."stores"("id","merchant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "order_template_active_name" ON "merchant_order_templates" USING btree ("member_id",coalesce("store_id", 0),lower("name")) WHERE "merchant_order_templates"."is_active";--> statement-breakpoint
CREATE UNIQUE INDEX "sales_channel_active_name" ON "merchant_sales_channels" USING btree ("merchant_id",coalesce("store_id", 0),lower("name")) WHERE "merchant_sales_channels"."is_active";--> statement-breakpoint

-- العضوية والمتجر كلاهما من الجلسة. الصفر يمثل حسابًا بلا متاجر.
create function app_preset_scope(merchant integer, store integer) returns boolean language sql stable as $$
  select merchant = app_merchant_id() and (app_member_sees_all()
    or coalesce(store, 0) = any(app_member_store_ids()))
$$;
--> statement-breakpoint
create function app_manages_channels() returns boolean language sql stable as $$
  select exists (select from merchant_members m where m.id = app_member_id()
    and m.merchant_id = app_merchant_id() and m.job in ('owner', 'store_manager')
    and m.stopped_at is null)
$$;
--> statement-breakpoint
alter table merchant_sales_channels enable row level security;
--> statement-breakpoint
create policy sales_channels_read on merchant_sales_channels for select using (
  (select app_scope()) = 'system' or ((select app_member_sees_shipments()) and app_preset_scope(merchant_id, store_id))
);
--> statement-breakpoint
create policy sales_channels_add on merchant_sales_channels for insert with check (
  app_preset_scope(merchant_id, store_id) and (select app_manages_channels())
);
--> statement-breakpoint
create policy sales_channels_disable on merchant_sales_channels for update using (
  app_preset_scope(merchant_id, store_id) and (select app_manages_channels())
) with check (not is_active and app_preset_scope(merchant_id, store_id));
--> statement-breakpoint
grant select, insert, update(is_active, updated_at, store_id) on merchant_sales_channels to dahab_app;
--> statement-breakpoint
alter table merchant_order_templates enable row level security;
--> statement-breakpoint
create policy order_templates_read on merchant_order_templates for select using (
  (select app_scope()) = 'system' or (member_id = (select app_member_id())
    and app_preset_scope(merchant_id, store_id) and (select app_member_creates()))
);
--> statement-breakpoint
create policy order_templates_add on merchant_order_templates for insert with check (
  member_id = (select app_member_id()) and (select app_member_creates())
  and app_preset_scope(merchant_id, store_id)
  and (channel_id is null or exists (select from merchant_sales_channels c
    where c.id = channel_id and c.merchant_id = merchant_order_templates.merchant_id
      and c.store_id is not distinct from merchant_order_templates.store_id))
);
--> statement-breakpoint
create policy order_templates_disable on merchant_order_templates for update using (
  member_id = (select app_member_id()) and app_preset_scope(merchant_id, store_id)
  and (select app_member_creates())
) with check (not is_active and app_preset_scope(merchant_id, store_id));
--> statement-breakpoint
grant select, insert, update(is_active, updated_at, store_id) on merchant_order_templates to dahab_app;
--> statement-breakpoint
create policy merchant_sales_channels_main_store on merchant_sales_channels for update using (
  (select app_scope()) = 'system' and store_id is null
) with check ((select app_scope()) = 'system' and store_id is not null);
--> statement-breakpoint
create policy merchant_order_templates_main_store on merchant_order_templates for update using (
  (select app_scope()) = 'system' and store_id is null
) with check ((select app_scope()) = 'system' and store_id is not null);
