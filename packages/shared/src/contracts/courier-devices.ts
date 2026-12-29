/** هاتف جديد لمندوب: يوافق عليه مديره وهو أمامه، ما دامت الرسائل مغلقة */
import { z } from "zod";
import { idText } from "./fields.ts";

/** ما يراه المندوب في هاتفه وهو ينتظر */
export const ownDeviceSchema = z.object({
  askedAt: z.string(),
  managerName: z.string().nullable(),
  branchName: z.string().nullable(),
  branchPhone: z.string().nullable(),
});
export type OwnDevice = z.infer<typeof ownDeviceSchema>;

export const deviceRequestSchema = z.object({
  id: z.uuid(),
  courierId: z.uuid(),
  courierName: z.string(),
  branchName: z.string(),
  askedAt: z.string(),
  userAgent: z.string().nullable(),
  /** آخر هاتف عمل منه. null: لم يعمل من هاتف بعد */
  before: z.object({ userAgent: z.string().nullable(), lastSeenAt: z.string() }).nullable(),
});
export type DeviceRequest = z.infer<typeof deviceRequestSchema>;

export const deviceRequestsQuery = z.object({
  branchId: idText.optional(),
  courierId: z.uuid().optional(),
});
export const deviceDecisionBody = z.object({ approve: z.boolean() });
