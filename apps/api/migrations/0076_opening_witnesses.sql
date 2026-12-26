ALTER TABLE "opening_statements" ADD COLUMN "confirmed_by" uuid;--> statement-breakpoint
ALTER TABLE "opening_statements" ADD COLUMN "paper_by" uuid;--> statement-breakpoint
ALTER TABLE "opening_statements" ADD CONSTRAINT "opening_statements_confirmed_by_users_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opening_statements" ADD CONSTRAINT "opening_statements_paper_by_users_id_fk" FOREIGN KEY ("paper_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;