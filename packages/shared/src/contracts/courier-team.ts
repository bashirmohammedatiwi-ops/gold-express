/** المندوب الرئيسي ومن تحته: يعطي كلاً منهم قسماً مما معه، ونقدهم كلهم عليه */
import { z } from "zod";
import { DAY_STATES } from "./couriers.ts";

export const courierTeamMemberSchema = z.object({
  courierId: z.uuid(),
  courierName: z.string(),
  phone: z.string(),
  state: z.enum(DAY_STATES),
  /** ما بعهدته الآن */
  held: z.number().int(),
  /** ما سلّمه في يومه هذا */
  delivered: z.number().int(),
  /** ما قبضه ولم يُعدّ بعد، وهو على المندوب الرئيسي */
  cash: z.number().int(),
});
export const courierTeamSchema = z.object({
  /** من هو تحته. null لمن يعمل وحده، أو هو الرئيسي */
  main: z.object({ courierName: z.string(), phone: z.string() }).nullable(),
  members: z.array(courierTeamMemberSchema),
});
export type CourierTeam = z.infer<typeof courierTeamSchema>;

export const GIVEN_AT_ONCE = 200;
/** إلى واحد ممن تحته، أو إلى نفسه ليستعيدها */
export const giveToTeamBody = z.object({
  courierId: z.uuid(),
  numbers: z.array(z.string().max(40)).min(1).max(GIVEN_AT_ONCE),
});
export const givenToTeamSchema = z.object({
  /** ما انتقل الآن. ما كان معه من قبل لا يُحسب */
  moved: z.number().int(),
});
