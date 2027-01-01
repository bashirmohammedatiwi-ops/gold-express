/** فتح فرع كاملاً في خطوة واحدة: بياناته وأول موظفيه ومساراته ومناطقه وأرقامه، أو لا شيء منها */
import { z } from "zod";
import { BRANCH_NEED_CODES } from "../branch-needs.ts";
import { areaCreateBody, MOST_AREAS } from "./areas.ts";
import { branchRouteFields, named } from "./branch-routes.ts";
import { id, phoneSchema, text } from "./fields.ts";
import { branchCreateBody } from "./organization.ts";

const newPerson = z.object({ fullName: text(120, 3), phone: phoneSchema });
/** يخرج من الفرع الجديد إلى هذا الفرع. ما يحمله مندوب يحمله مندوب الربط الذي يُضاف معه */
const newBranchRoute = branchRouteFields
  .omit({ driverId: true })
  .extend({ branchId: id, bothWays: z.boolean() })
  .transform(named);

export const branchOpenBody = branchCreateBody.extend({
  manager: newPerson.nullable().default(null),
  /** يحمل رحلات الفرع إلى الفروع الأخرى */
  linkCourier: newPerson.nullable().default(null),
  routes: z.array(newBranchRoute).max(100).default([]),
  /** يوصل إليها فرع آخر الآن. تنتقل يوم يبدأ هذا الفرع، فلا يتوقف التوصيل إليها قبله */
  areasAtOpening: z.array(id).max(MOST_AREAS, `${MOST_AREAS} منطقة كحد أقصى`).default([]),
  newAreas: z
    .array(areaCreateBody.omit({ branchId: true }))
    .max(MOST_AREAS)
    .default([]),
  /** تُنسخ أرقام عمله من هذا الفرع. null يتبع أرقام الشركة */
  rulesFrom: id.nullable().default(null),
});
export type BranchOpenBody = z.input<typeof branchOpenBody>;

export const branchOpenedSchema = z.object({
  id,
  /** تظهر كلمة كل منهم مرة واحدة */
  accounts: z.array(
    z.object({ fullName: z.string(), phone: z.string(), temporaryPassword: z.string() }),
  ),
});
export type BranchOpened = z.infer<typeof branchOpenedSchema>;

export const branchNeedsSchema = z.object({
  missing: z.array(z.enum(BRANCH_NEED_CODES)),
  /** يوصل إليها غيره الآن، وتنتقل إليه يوم يبدأ */
  areasAtOpening: z.array(id),
  /** يوصل إليها الآن */
  areas: z.number().int(),
  /** من هذه وتلك ما لا سعر له */
  unpriced: z.number().int(),
  /** مناطقه الآن بلا مندوب يأخذها */
  uncovered: z.number().int(),
  /** مندوبون بلا عمولة ولا راتب، لا عندهم ولا من أرقام الفرع والشركة */
  unpaidCount: z.number().int(),
  /** أسماؤهم لمن يحدد الأجر أو يرى الموظفين. لغيره فارغة */
  unpaid: z.array(z.object({ id: z.uuid(), name: z.string() })),
  /** لما ينقص وليس من عمل القارئ: أدوار من يكمله الآن. فارغة إذا لا أحد بعد */
  doers: z.partialRecord(z.enum(BRANCH_NEED_CODES), z.array(z.string())),
});
export type BranchNeeds = z.infer<typeof branchNeedsSchema>;
