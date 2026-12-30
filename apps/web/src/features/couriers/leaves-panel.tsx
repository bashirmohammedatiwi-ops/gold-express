"use client";

import type { CourierRow } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ChooseOption } from "@/components/choices";
import {
  Button,
  DateField,
  Dialog,
  FormActions,
  FormError,
  fieldErrors,
  ListState,
  Panel,
  PanelTitle,
  Row,
  Rows,
  SelectField,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatDate, isoDate } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { leavesQuery } from "@/lib/work-queries";

/** المجاز لا تُوزع عليه شحنة، وما معه يعود في آخر يوم عمل قبل إجازته */
export function LeavesPanel({
  branchId,
  couriers,
  mayManage,
}: {
  branchId: number;
  couriers: CourierRow[];
  mayManage: boolean;
}) {
  const query = useQuery(leavesQuery(branchId));
  const remove = useSave((id: number) => api(`/courier-leaves/${id}`, { method: "DELETE" }));
  const [adding, setAdding] = useState(false);
  return (
    <Panel>
      <PanelTitle
        aside={
          mayManage && (
            <Button variant="secondary" onClick={() => setAdding(true)}>
              إجازة جديدة
            </Button>
          )
        }
      >
        الإجازات الحالية والقادمة
      </PanelTitle>
      <Rows>
        {query.data?.map((leave) => (
          <Row
            key={leave.id}
            title={leave.courierName}
            detail={[
              leave.from === leave.to
                ? formatDate(leave.from)
                : `من ${formatDate(leave.from)} إلى ${formatDate(leave.to)}`,
              leave.note,
            ]
              .filter(Boolean)
              .join("، ")}
            aside={
              mayManage && (
                <Button
                  variant="quiet"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(leave.id)}
                >
                  إلغاء
                </Button>
              )
            }
          />
        ))}
      </Rows>
      <FormError error={remove.error} />
      {query.data?.length === 0 ? (
        <p className="px-5 pb-5 text-muted">لا توجد إجازات.</p>
      ) : (
        <ListState query={query} empty={false} emptyText="" />
      )}
      {adding && <LeaveDialog couriers={couriers} onClose={() => setAdding(false)} />}
    </Panel>
  );
}

function LeaveDialog({ couriers, onClose }: { couriers: CourierRow[]; onClose: () => void }) {
  const save = useSave(({ courierId, ...body }: Record<string, string>) =>
    api(`/couriers/${courierId}/leaves`, { method: "POST", body }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog title="إجازة جديدة" onClose={onClose}>
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4 sm:grid-cols-2"
      >
        <SelectField
          label="المندوب"
          name="courierId"
          defaultValue=""
          required
          error={errors.courierId}
        >
          <ChooseOption />
          {couriers
            .filter(({ isActive }) => isActive)
            .map(({ courierId, courierName }) => (
              <option key={courierId} value={courierId}>
                {courierName}
              </option>
            ))}
        </SelectField>
        <TextField label="ملاحظة (اختياري)" name="note" error={errors.note} />
        <DateField label="من" name="from" min={isoDate()} required error={errors.from} />
        <DateField label="إلى" name="to" min={isoDate()} required error={errors.to} />
        <FormActions save={save} label="حفظ الإجازة" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
