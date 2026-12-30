/** مندوب تعطلت مركبته في الطريق، وأرسل مكانه، وينتظر من يكلمه */
import type { Db } from "../../db/client.ts";
import { CourierReportsService } from "../../modules/courier-reports/reports.service.ts";
import { OperationsService } from "../../modules/shipments/operations.service.ts";
import { actorFrom } from "./actors.ts";
import type { DemoUser } from "./company.ts";
import { demoEvents } from "./demo-events.ts";

export async function addReportScene(db: Db, courier: DemoUser): Promise<void> {
  const reports = new CourierReportsService(db, new OperationsService(db, demoEvents()));
  const now = new Date().toISOString();
  await reports.receive(actorFrom(courier), {
    ...{ requestId: crypto.randomUUID(), kind: "vehicle", at: now, sentAt: now },
    // قرب ساحة ثورة العشرين في النجف
    ...{ lat: 31.9996, lng: 44.3348 },
  });
}
