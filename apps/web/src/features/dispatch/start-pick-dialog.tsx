"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dialog, FormActions } from "@/components/ui";
import { CourierChoice } from "@/features/bulk/courier-choice";
import { queryString } from "@/lib/api";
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
          router.push(`/dispatch/scan${queryString({ courierId, day })}`);
        }}
      >
        <CourierChoice branchId={branchId} value={courierId} onChange={setCourierId} />
        <FormActions
          save={{ error: null, isPending: false }}
          label="ابدأ المسح"
          onCancel={onClose}
        />
      </form>
    </Dialog>
  );
}
