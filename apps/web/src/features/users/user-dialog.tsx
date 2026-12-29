"use client";

import { can, type User, type UserWithPassword } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import {
  Dialog,
  FormActions,
  fieldErrors,
  ListState,
  SelectField,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { rolesQuery, useMe, useSave } from "@/lib/queries";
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
  /** كلمة سر من أُضيف الآن */
  onIssued?: (issued: UserWithPassword) => void;
}) {
  const mayWrite = can(useMe(), "users.write") && (!user || user.manageable);
  const roleQuery = useQuery({ ...rolesQuery, enabled: mayWrite });
  const roles = roleQuery.data;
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
  if (!mayWrite)
    return (
      <Dialog title="بيانات الموظف" onClose={onClose}>
        <p>لا تملك صلاحية تعديل هذا الحساب.</p>
      </Dialog>
    );
  if (!roles?.some((role) => role.grantable)) {
    return (
      <Dialog title={user ? user.fullName : "موظف جديد"} onClose={onClose}>
        <ListState query={roleQuery} empty emptyText="لا توجد أدوار يمكنك منحها." />
      </Dialog>
    );
  }

  return (
    <Dialog title={user ? user.fullName : "موظف جديد"} onClose={onClose}>
      <form
        onSubmit={(event) => {
          const { fullName, phone, isActive, ...fields } = formObject(event);
          const placement = placementOf(fields);
          if (user) {
            // لا يُخرج تصحيح الاسم وحده الموظف من أجهزته ولا يعيد كتابة موقعه القديم.
            const unchanged =
              user.role === placement.role &&
              user.scope === placement.scope &&
              user.branchId === placement.branchId &&
              user.stationId === placement.stationId &&
              user.regionId === placement.regionId;
            if (unchanged && phone === user.phone && isActive === String(user.isActive)) {
              update.mutate({ fullName }, { onSuccess: onClose });
              return;
            }
            // الإيقاف نفسه ينهي الجلسات ولا يحتاج إلى قراءة دليل الإقليم أو إعادة التعيين.
            const keepLocation =
              unchanged && (isActive === "false" || (fields.stoppedRegion && user.isActive));
            const body = {
              fullName,
              phone,
              isActive: isActive === "true",
              ...(!keepLocation && { placement }),
            };
            update.mutate(body, { onSuccess: onClose });
          } else {
            create.mutate(
              { fullName, phone, ...placement },
              { onSuccess: (issued) => onIssued?.(issued) },
            );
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
        <FormActions save={save} label={user ? "حفظ التعديل" : "إضافة الموظف"} onCancel={onClose} />
      </form>
    </Dialog>
  );
}
