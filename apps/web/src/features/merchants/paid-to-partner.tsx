"use client";

import { can } from "@dahab/shared";
import { useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { Button, Notice } from "@/components/ui";
import { useMe } from "@/lib/queries";

/** مال هذا التاجر يخرج في دفعات الشريك، حتى ينتهي اتفاقهما أو تفصله الإدارة */
export function PaidToPartner({
  merchantId,
  payeeName,
}: {
  merchantId: number;
  payeeName: string;
}) {
  const manages = can(useMe(), "partners.write");
  const [splitting, setSplitting] = useState(false);
  return (
    <Notice tone="neutral">
      <div className="flex flex-wrap items-center justify-between gap-3">
        يستلم ماله الشريك {payeeName} مع مال بقية تجاره.
        {manages && (
          <Button variant="secondary" onClick={() => setSplitting(true)}>
            ادفع له مباشرة
          </Button>
        )}
      </div>
      {splitting && (
        <NoteDialog
          path={`/merchants/${merchantId}/pay-directly`}
          title="الدفع للتاجر مباشرة"
          description={`ما لم يُدفع بعد وما يأتي يخرج له هو، لا للشريك ${payeeName}. ولا يعود إلى الشريك بعدها.`}
          label="لماذا؟"
          action="ادفع له مباشرة"
          onClose={() => setSplitting(false)}
        />
      )}
    </Notice>
  );
}
