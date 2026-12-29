"use client";

import type { OwnShipment } from "@dahab/shared";
import { useState } from "react";
import { Button } from "@/components/ui";
import { SureDialog } from "../shell/sure-dialog";

/** ما زال عنده، فيلغيه بلا سؤال أحد ولا أجرة. ويبقى في «انتهى بلا توصيل» */
export function CancelOrder({ order: { number, recipientName } }: { order: OwnShipment }) {
  const [isOpen, setOpen] = useState(false);
  return (
    <div>
      <Button variant="danger" onClick={() => setOpen(true)}>
        ألغِ الطلب
      </Button>
      {isOpen && (
        <SureDialog
          path={`/shipments/${number}/cancel`}
          title={`إلغاء طلب ${recipientName ?? number}؟`}
          description="لا يأخذه المندوب، ولا أجرة عليك. لا يُفتح بعد إلغائه."
          action="ألغه"
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}
