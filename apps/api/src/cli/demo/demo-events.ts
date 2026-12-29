import { Events } from "../../lib/events.ts";
import { countShipment } from "../../modules/dashboard/branch-days.ts";

/** المشاهد التي تُضاف بعد الأيام العشوائية تحدّث عدادات الفروع كما يفعل الخادم. */
export function demoEvents() {
  const events = new Events();
  events.onShipment(countShipment);
  return events;
}
