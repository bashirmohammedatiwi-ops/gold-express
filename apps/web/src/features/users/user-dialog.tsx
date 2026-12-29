"use client";

import type { User, UserWithPassword } from "@dahab/shared";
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
import { rolesQuery, useSave } from "@/lib/queries";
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
  const roleQuery = useQuery(rolesQuery);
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
            // تغيير بيانات صاحب إقليم متوقف أو إيقافه لا يعيد تعيينه فيه.
            const keepStopped =
              fields.stoppedRegion &&
              user.scope === "region" &&
              placement.scope === "region" &&
              user.role === placement.role &&
              user.regionId === placement.regionId &&
              String(user.regionId) === fields.stoppedRegion &&
              (user.isActive || isActive === "false");
            const body = {
              fullName,
              phone,
              isActive: isActive === "true",
              ...(keepStopped ? {} : { placement }),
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
