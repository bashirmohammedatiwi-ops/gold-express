"use client";

import {
  can,
  PERMISSION_LABELS,
  PERMISSIONS,
  type Role,
  type RoleInput,
  SCOPE_LABELS,
  SCOPES,
  SENSITIVE_PERMISSIONS,
  SYSTEM_PERMISSION,
} from "@dahab/shared";
import { useState } from "react";
import {
  CheckGroup,
  CheckLine,
  Dialog,
  FormActions,
  fieldErrors,
  Notice,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";

import { RoleAccess, RoleChanges } from "./role-access";

const EMPTY: RoleInput = {
  label: "",
  hint: "",
  scopes: ["branch"],
  permissions: ["dashboard.use"],
  grants: [],
  requiresMfa: false,
};

export function RoleDialog({
  role,
  roles,
  onClose,
}: {
  role: Role | null;
  roles: Role[];
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<RoleInput>(role ?? EMPTY);
  const change = (next: Partial<RoleInput>) => setDraft({ ...draft, ...next });
  const save = useSave(({ label, hint, scopes, permissions, grants }: RoleInput) =>
    api(role ? `/roles/${role.key}` : "/roles", {
      method: role ? "PUT" : "POST",
      body: { label, hint, scopes, permissions, grants, requiresMfa },
    }),
  );
  const isSensitive = draft.permissions.some((p) => SENSITIVE_PERMISSIONS.includes(p));
  const requiresMfa = isSensitive || draft.requiresMfa;
  const errors = fieldErrors(save.error);

  return (
    <Dialog
      title={role ? `تعديل ${role.label}` : "دور جديد"}
      description="الدور يحدد ما يفعله الشخص، والنطاق يحدد أين."
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(draft, { onSuccess: onClose });
        }}
        className="grid gap-5"
      >
        <TextField
          label="اسم الدور"
          value={draft.label}
          onChange={(event) => change({ label: event.target.value })}
          required
          error={errors.label}
        />
        <TextField
          label="ماذا يفعل"
          value={draft.hint}
          onChange={(event) => change({ hint: event.target.value })}
          required
          error={errors.hint}
        />
        <CheckGroup
          title="أين يعمل"
          options={SCOPES.map((scope) => [scope, SCOPE_LABELS[scope]])}
          chosen={draft.scopes}
          onChange={(scopes) => change({ scopes })}
          error={errors.scopes}
        />
        <CheckGroup
          title="ماذا يستطيع"
          options={PERMISSIONS.filter((p) => p !== SYSTEM_PERMISSION).map((p) => [
            p,
            PERMISSION_LABELS[p],
          ])}
          chosen={draft.permissions}
          onChange={(permissions) => change({ permissions })}
          error={errors.permissions}
        />
        {draft.permissions.includes("users.write") && (
          <CheckGroup
            title="أي أدوار يمنحها لغيره"
            options={roles.filter((r) => !can(r, SYSTEM_PERMISSION)).map((r) => [r.key, r.label])}
            chosen={draft.grants}
            onChange={(grants) => change({ grants })}
            error={errors.grants}
          />
        )}
        <CheckLine
          checked={requiresMfa}
          disabled={isSensitive}
          onChange={(on) => change({ requiresMfa: on })}
        >
          التحقق بخطوتين إلزامي
          {isSensitive && <span className="text-muted">، لأن فيه صلاحية حساسة</span>}
        </CheckLine>
        <RoleAccess role={draft} roles={roles} />
        {role && <RoleChanges role={role} draft={{ ...draft, requiresMfa }} roles={roles} />}
        {role && role.holders > 0 && (
          <Notice tone="warn">
            يحمله {formatNumber(role.holders)} الآن، ويسري عليهم التعديل فوراً.
          </Notice>
        )}
        <FormActions save={save} label={role ? "حفظ التعديل" : "إضافة الدور"} onCancel={onClose} />
      </form>
    </Dialog>
  );
}
