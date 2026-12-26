ALTER TABLE "merchant_dues" ADD CONSTRAINT "merchant_dues_old_number_clean" CHECK ("merchant_dues"."old_number" !~ '[[:space:]٠-٩۰-۹a-z]');--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_old_number_clean" CHECK ("shipments"."old_number" !~ '[[:space:]٠-٩۰-۹a-z]');
--> statement-breakpoint
-- الماسح يقرأ كل ما يطابق الرقم، في فرعه وفي غيره (find-parcel.ts)
drop function parcel_branch(text);
