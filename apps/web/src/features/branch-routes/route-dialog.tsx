"use client";

import type { BranchRoute } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { BranchField, DestinationField } from "@/components/choices";
import { CheckLine, Dialog, FormActions, fieldErrors, SelectField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";
import { courierRowsQuery } from "@/lib/work-queries";
import { RouteFields, routeBody } from "./route-fields";

/** مسار جديد، أو تعديل مسار. الفرعان لا يتغيران بعد الإضافة */
export function RouteDialog({
  route,
  branchId,
  onClose,
}: {
  route?: BranchRoute;
  /** فرع الانطلاق المقترح */
  branchId?: string;
  onClose: () => void;
}) {
  const [from, setFrom] = useState(String(route?.fromBranchId ?? branchId ?? ""));
  const [days, setDays] = useState(route?.days ?? []);
  const [bothWays, setBothWays] = useState(true);
  const [isActive, setActive] = useState(route?.isActive ?? true);
  const save = useSave((body: object) =>
    api(route ? `/branch-routes/${route.id}` : "/branch-routes", {
      method: route ? "PUT" : "POST",
      body,
    }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog
      title={route ? `من ${route.fromBranchName} إلى ${route.toBranchName}` : "مسار جديد"}
      description={
        route
          ? "ما تغيّره يسري على الرحلات القادمة. ما انطلق تبقى كلفته كما حُسبت."
          : "تأخذ كل رحلة بين الفرعين من يحملها وكلفتها من هنا."
      }
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          const form = formObject(event);
          const body = { ...routeBody(form, days), driverId: form.driverId || null };
          save.mutate(
            route
              ? { ...body, isActive }
              : {
                  ...body,
                  bothWays,
                  fromBranchId: Number(from),
                  toBranchId: Number(form.toBranchId),
                },
            { onSuccess: onClose },
          );
        }}
        className="grid gap-4 sm:grid-cols-2"
      >
        {!route && (
          <>
            <BranchField
              label="من فرع"
              name="fromBranchId"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              error={errors.fromBranchId}
            />
            <DestinationField from={Number(from)} error={errors.toBranchId} />
          </>
        )}
        <RouteFields route={route} days={days} onDays={setDays} errors={errors} />
        <div className="sm:col-span-2">
          <DriverField
            from={Number(from)}
            defaultValue={route?.driverId ?? ""}
            error={errors.driverId}
          />
        </div>
        <div className="sm:col-span-2">
          {route ? (
            <CheckLine checked={isActive} onChange={setActive}>
              المسار يعمل
            </CheckLine>
          ) : (
            <CheckLine checked={bothWays} onChange={setBothWays}>
              أضف الرجوع أيضاً بالأرقام نفسها
            </CheckLine>
          )}
        </div>
        <div className="sm:col-span-2">
          <FormActions
            save={save}
            label={route ? "حفظ التعديل" : "إضافة المسار"}
            onCancel={onClose}
          />
        </div>
      </form>
    </Dialog>
  );
}

/** مندوب الربط من فرع الانطلاق: يقودها، أو يسلّمها لمن يحملها ويبقى مسؤولاً عنها */
function DriverField({
  from,
  defaultValue,
  error,
}: {
  from: number;
  defaultValue: string;
  error: string | undefined;
}) {
  const drivers = useQuery({ ...courierRowsQuery(from), enabled: from > 0 }).data ?? [];
  return (
    <SelectField
      key={`${from}-${drivers.length}`}
      label="مندوب الربط (اختياري)"
      name="driverId"
      defaultValue={defaultValue}
      hint="يُقترح عند فتح كل رحلة، والشحنات على ذمته حتى تصل"
      error={error}
    >
      <option value="">يُختار عند فتح الرحلة</option>
      {drivers
        .filter(({ isActive, courierId }) => isActive || courierId === defaultValue)
        .map(({ courierId, courierName }) => (
          <option key={courierId} value={courierId}>
            {courierName}
          </option>
        ))}
    </SelectField>
  );
}
