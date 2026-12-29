/** الموظفون وأدوارهم */
import { z } from "zod";
import { SCOPES } from "../access.ts";
import { id, idText, phoneSchema, searchText, text } from "./fields.ts";
import { roleKeySchema } from "./roles.ts";

const placementFields = {
  role: roleKeySchema,
  scope: z.enum(SCOPES, "اختر النطاق"),
  regionId: id.nullable(),
  branchId: id.nullable(),
  /** اختياري: يربط موظف المخزن بمحطة داخل فرعه */
  stationId: id.nullable().default(null),
};

function checkPlacement(
  value: z.output<z.ZodObject<typeof placementFields>>,
  ctx: z.RefinementCtx,
): void {
  if ((value.scope === "region") !== (value.regionId !== null)) {
    ctx.addIssue({ code: "custom", path: ["regionId"], message: "اختر الإقليم" });
  }
  if ((value.scope === "branch") !== (value.branchId !== null)) {
    ctx.addIssue({ code: "custom", path: ["branchId"], message: "اختر الفرع" });
  }
  if (value.stationId !== null && value.branchId === null) {
    ctx.addIssue({ code: "custom", path: ["stationId"], message: "المحطة لموظفي الفروع فقط" });
  }
}

export const placementSchema = z.object(placementFields).superRefine(checkPlacement);

export const userCreateBody = z
  .object({ fullName: text(120, 3), phone: phoneSchema, ...placementFields })
  .superRefine(checkPlacement);

/** الدور والنطاق يتغيران معاً دائماً، فلا يبقى مستخدم بنطاق لا يناسب دوره */
export const userUpdateBody = z
  .object({
    fullName: text(120, 3),
    phone: phoneSchema,
    isActive: z.boolean(),
    placement: placementSchema,
  })
  .partial();

/** هوية الموظف ومكانه */
export const accountSchema = z.object({
  id: z.uuid(),
  fullName: z.string(),
  phone: z.string(),
  role: z.string(),
  roleLabel: z.string(),
  /** التحقق بخطوتين إلزامي لدوره */
  requiresMfa: z.boolean(),
  scope: z.enum(SCOPES),
  regionId: id.nullable(),
  regionName: z.string().nullable(),
  branchId: id.nullable(),
  branchName: z.string().nullable(),
  mfaEnabled: z.boolean(),
});

export const userSchema = accountSchema.extend({
  stationId: id.nullable(),
  stationName: z.string().nullable(),
  isActive: z.boolean(),
  mustChangePassword: z.boolean(),
  lastLoginAt: z.string().nullable(),
  createdAt: z.string(),
  /** هل يستطيع المستخدم الحالي تعديل هذا الحساب؟ */
  manageable: z.boolean(),
});
export type User = z.infer<typeof userSchema>;

export const userListQuery = z.object({
  id: z.uuid().optional(),
  q: searchText,
  role: roleKeySchema.optional(),
  branchId: idText.optional(),
  status: z.enum(["active", "inactive"]).optional(),
  /** مرشحو التغطية قبل اختيار دورها وفروعها وأيامها */
  coverEligible: z.stringbool().optional(),
  /** حسابات تنتظر خطوة من صاحبها */
  pending: z.enum(["mfa", "first_login"]).optional(),
  cursor: z.uuid().optional(),
});
export const userListSchema = z.object({
  items: z.array(userSchema),
  nextCursor: z.string().nullable(),
});
export type UserList = z.infer<typeof userListSchema>;

export const userWithPasswordSchema = z.object({
  user: userSchema,
  /** تظهر مرة واحدة فقط ولا تُحفظ */
  temporaryPassword: z.string(),
});
export type UserWithPassword = z.infer<typeof userWithPasswordSchema>;
