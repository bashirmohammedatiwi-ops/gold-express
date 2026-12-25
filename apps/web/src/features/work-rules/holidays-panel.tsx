"use client";

import type { Holiday } from "@dahab/shared";
import {
  Badge,
  Button,
  FormActions,
  FormError,
  fieldErrors,
  Panel,
  PanelTitle,
  Row,
  Rows,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatDate, isoDate } from "@/lib/format";
import { useSave } from "@/lib/queries";

/** العطلة لا تُحسب من مدة بقاء الشحنة، ولا يُقبل تأجيل إليها */
export function HolidaysPanel({
  branchId,
  holidays,
  canWrite,
}: {
  branchId: number | null;
  holidays: Holiday[];
  canWrite: boolean;
}) {
  const add = useSave((body: object) => api("/holidays", { method: "POST", body }));
  const remove = useSave((id: number) => api(`/holidays/${id}`, { method: "DELETE" }));
  const errors = fieldErrors(add.error);
  return (
    <Panel>
      <PanelTitle>العطل الرسمية</PanelTitle>
      <Rows>
        {holidays.map(({ id, day, name, forCompany }) => (
          <Row
            key={id}
            title={name}
            detail={formatDate(day)}
            aside={
              <>
                {branchId !== null && <Badge>{forCompany ? "للشركة" : "لهذا الفرع"}</Badge>}
                {canWrite && forCompany === (branchId === null) && (
                  <Button
                    variant="quiet"
                    aria-label={`حذف عطلة ${name}`}
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(id)}
                  >
                    حذف
                  </Button>
                )}
              </>
            }
          />
        ))}
      </Rows>
      {holidays.length === 0 && <p className="px-5 pb-5 text-muted">لا توجد عطل قادمة.</p>}
      <FormError error={remove.error} />
      {canWrite && (
        <form
          onSubmit={(event) => {
            const form = event.currentTarget;
            add.mutate({ branchId, ...formObject(event) }, { onSuccess: () => form.reset() });
          }}
          className="grid gap-4 border-t border-line p-5"
        >
          <TextField label="اسم العطلة" name="name" required error={errors.name} />
          <TextField
            label="اليوم"
            name="day"
            type="date"
            min={isoDate()}
            required
            error={errors.day}
          />
          <FormActions save={add} label="إضافة" />
        </form>
      )}
    </Panel>
  );
}
