"use client";

import {
  NEEDED_COLUMNS,
  type StaffUpload,
  UPLOAD_FIELD_CODES,
  UPLOAD_FIELDS,
  type UploadField,
} from "@dahab/shared";
import { useState } from "react";
import { Button, CheckLine, FormError, SelectField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject, numberOrNull } from "@/lib/form";
import { useSave } from "@/lib/queries";

const isNeeded = (field: UploadField) => NEEDED_COLUMNS.some((needed) => needed === field);

/** أي عمود في ملفه لأي حقل عندنا. ما لم نجده اللازم يُختار، والباقي يبقى فارغاً */
export function ColumnsForm({ upload, onSaved }: { upload: StaffUpload; onSaved?: () => void }) {
  const [inThousands, setInThousands] = useState(upload.inThousands);
  const save = useSave((body: object) =>
    api(`/shipment-uploads/${upload.id}/columns`, { method: "PUT", body }),
  );
  const chosen = new Map(upload.columns.map(({ field, column }) => [field, column]));
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        const fields = formObject(event);
        const columns = UPLOAD_FIELD_CODES.flatMap((field) => {
          const column = numberOrNull(fields[field]);
          return column === null ? [] : [{ field, column }];
        });
        save.mutate({ columns, inThousands }, { onSuccess: onSaved });
      }}
    >
      <div className="grid items-start gap-4 sm:grid-cols-2">
        {UPLOAD_FIELD_CODES.map((field) => (
          <SelectField
            key={field}
            label={UPLOAD_FIELDS[field]}
            name={field}
            defaultValue={chosen.get(field) ?? ""}
            required={isNeeded(field)}
          >
            <option value="">{isNeeded(field) ? "اختر" : "ليس في الملف"}</option>
            {upload.headers.map((header, column) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: رقم العمود هو هويته
              <option key={column} value={column}>
                {header || `العمود ${column + 1}`}
              </option>
            ))}
          </SelectField>
        ))}
      </div>
      <CheckLine checked={inThousands} onChange={setInThousands}>
        المبالغ مكتوبة بالألف: 45 تعني 45,000
      </CheckLine>
      <FormError error={save.error} />
      <Button type="submit" busy={save.isPending} className="justify-self-end">
        اقرأ الملف بهذه الأعمدة
      </Button>
    </form>
  );
}
