/** الأدوار وصلاحياتها */
import { z } from "zod";
import { PERMISSIONS, SCOPES, SENSITIVE_PERMISSIONS, SYSTEM_PERMISSION } from "../access.ts";
import { text } from "./fields.ts";

export const roleKeySchema = z.string().regex(/^[a-z][a-z0-9_]{1,40}$/, "اختر الدور");

export const roleBody = z
  .object({
    label: text(40, 2),
    hint: text(160, 3),
    scopes: z.array(z.enum(SCOPES)).min(1, "اختر نطاقاً واحداً على الأقل"),
    permissions: z.array(z.enum(PERMISSIONS)),
    grants: z.array(roleKeySchema),
    requiresMfa: z.boolean(),
  })
  .superRefine((role, ctx) => {
    if (role.permissions.includes(SYSTEM_PERMISSION)) {
      ctx.addIssue({
        code: "custom",
        path: ["permissions"],
        message: "إدارة النظام لدور الإدارة العامة وحده",
      });
    }
    const sensitive = role.permissions.some((p) => SENSITIVE_PERMISSIONS.includes(p));
    if (sensitive && !role.requiresMfa) {
      ctx.addIssue({
        code: "custom",
        path: ["requiresMfa"],
        message: "في هذا الدور صلاحية حساسة، فالتحقق بخطوتين إلزامي له",
      });
    }
  });
export type RoleInput = z.input<typeof roleBody>;

export const roleSchema = z.object({
  key: z.string(),
  label: z.string(),
  hint: z.string(),
  scopes: z.array(z.enum(SCOPES)),
  permissions: z.array(z.enum(PERMISSIONS)),
  grants: z.array(z.string()),
  requiresMfa: z.boolean(),
  isStaff: z.boolean(),
  /** عدد من يحملونه ضمن نطاق المستخدم الحالي */
  holders: z.number().int(),
  /** هل يستطيع المستخدم الحالي منح هذا الدور؟ */
  grantable: z.boolean(),
});
export type Role = z.infer<typeof roleSchema>;
