CREATE INDEX "shipment_events_store_idx" ON "shipment_events" USING btree ("branch_id","shipment_id") WHERE "shipment_events"."type" in ('warehouse_in', 'arrive', 'back_to_warehouse');--> statement-breakpoint
CREATE INDEX "shipments_delivered_at_idx" ON "shipments" USING btree ("status_changed_at") WHERE "shipments"."status" in ('delivered', 'partially_delivered');--> statement-breakpoint
CREATE INDEX "shipments_reason_idx" ON "shipments" USING btree ("failure_reason","id") WHERE "shipments"."failure_reason" is not null;--> statement-breakpoint
CREATE INDEX "shipments_attempts_idx" ON "shipments" USING btree ("attempts","id") WHERE "shipments"."attempts" > 1;--> statement-breakpoint
CREATE INDEX "shipments_amount_idx" ON "shipments" USING btree ("cod_amount");