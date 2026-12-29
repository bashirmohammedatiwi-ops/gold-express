"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChooseOption } from "@/components/choices";
import { Dialog, FormActions, ListState, SelectField } from "@/components/ui";
import { queryString } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useAvailable } from "./available";
import type { DispatchPlace } from "./candidates";

/** من يأخذ الكومة، قبل أن يبدأ المسح */
export function StartPickDialog({
  place: { branchId, day },
  onClose,
}: {
  place: DispatchPlace;
  onClose: () => void;
}) {
  const router = useRouter();
  const [courierId, setCourierId] = useState("");
  const { issue, rows, state } = useAvailable(day, branchId);
  const valid = rows.some((row) => row.courierId === courierId);
  return (
    <Dialog
      title="أسند بالمسح"
      description="اختر المندوب، وامسح كومته، ثم اعتمدها مرة واحدة"
      onClose={onClose}
    >
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid) return;
          router.push(`/dispatch/scan${queryString({ courierId, day })}`);
        }}
      >
        {issue ? (
          <p role="alert">{issue}</p>
        ) : rows.length ? (
          <SelectField
            label="المندوب"
            required
            value={valid ? courierId : ""}
            onChange={(event) => setCourierId(event.target.value)}
          >
            <ChooseOption />
            {rows.map((row) => (
              <option key={row.courierId} value={row.courierId}>
                {row.courierName}، عليه {formatNumber(row.assigned)} من {formatNumber(row.load)}
              </option>
            ))}
          </SelectField>
        ) : (
          <ListState query={state} empty emptyText="لا يوجد مندوب متاح ليوم التوزيع المحدد" />
        )}
        <FormActions
          disabled={!valid}
          save={{ error: null, isPending: false }}
          label="ابدأ المسح"
          onCancel={onClose}
        />
      </form>
    </Dialog>
  );
}
