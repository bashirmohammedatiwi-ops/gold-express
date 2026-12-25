"use client";

import type { User, UserWithPassword } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Dialog, FormActions, fieldErrors, SelectField, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { rolesQuery, useSave } from "@/lib/queries";
import { AccountRecovery } from "./account-recovery";
import { PlacementFields, placementOf } from "./placement-fields";

export function UserDialog({
  user,
  defaultBranchId,
  onClose,
  onIssued,
}: {
  user: User | null;
  defaultBranchId: string;
  onClose: () => void;
  onIssued: (issued: UserWithPassword) => void;
}) {
  const roles = useQuery(rolesQuery).data?.filter((role) => role.grantable);
  const create = useSave((body: object) =>
    api<UserWithPassword>("/users", { method: "POST", body }),
  );
  const update = useSave((body: object) =>
    api<User>(`/users/${user?.id}`, { method: "PATCH", body }),
  );
  const save = user ? update : create;
  const raw = fieldErrors(save.error);
  // عند التعديل تصل أخطاء الدور والنطاق تحت placement
  const errorOf = (name: string) => raw[name] ?? raw[`placement.${name}`];
  if (!roles) return null;

  return (
    <Dialog title={user ? user.fullName : "مستخدم جديد"} onClose={onClose}>
      <form
        onSubmit={(event) => {
          const { fullName, phone, isActive, ...fields } = formObject(event);
          const placement = placementOf(fields);
          if (user) {
            const body = { fullName, phone, isActive: isActive === "true", placement };
            update.mutate(body, { onSuccess: onClose });
          } else {
            create.mutate({ fullName, phone, ...placement }, { onSuccess: onIssued });
          }
        }}
        className="grid gap-4 sm:grid-cols-2"
      >
        <TextField
          label="الاسم الكامل"
          name="fullName"
          defaultValue={user?.fullName}
          required
          error={errorOf("fullName")}
        />
        <TextField
          label="رقم الموبايل"
          name="phone"
          type="tel"
          dir="ltr"
          defaultValue={user?.phone}
          placeholder="0770 123 4567"
          required
          error={errorOf("phone")}
          hint="يدخل به إلى النظام"
        />
        <PlacementFields
          user={user}
          roles={roles}
          defaultBranchId={defaultBranchId}
          errorOf={errorOf}
        />
        {user && (
          <SelectField
            label="الحالة"
            name="isActive"
            defaultValue={String(user.isActive)}
            hint="الإيقاف يخرجه من كل أجهزته فوراً."
          >
            <option value="true">فعال</option>
            <option value="false">متوقف</option>
          </SelectField>
        )}
        <FormActions
          save={save}
          label={user ? "حفظ التعديل" : "إضافة المستخدم"}
          onCancel={onClose}
        />
      </form>
      {user && <AccountRecovery user={user} onIssued={onIssued} onDone={onClose} />}
    </Dialog>
  );
}
