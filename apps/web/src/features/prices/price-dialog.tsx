"use client";

import { GOVERNORATES, PRICE_NOTICE_DAYS } from "@dahab/shared";
import { useState } from "react";
import { BranchField } from "@/components/choices";
import {
  Button,
  CheckLine,
  Dialog,
  FormActions,
  fieldErrors,
  Notice,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject, numberOrNull, startOfDay } from "@/lib/form";
import { isoDate } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { zoneLabel } from "./destination-grid";
import { PriceImpact } from "./price-impact";
import type { PriceCell } from "./price-value";

/** سعر جديد لوجهة. القديم لا يُمحى، فالشحنات السابقة تبقى عليه */
export function PriceDialog({
  title,
  priceListId,
  cell,
  current,
  onClose,
}: {
  title: string;
  priceListId: number | null;
  cell: PriceCell;
  current: number | null;
  onClose: () => void;
}) {
  const [originBranchId, setOrigin] = useState(cell.originBranchId?.toString() ?? "");
  const [fee, setFee] = useState(current?.toString() ?? "");
  const [ends, setEnds] = useState(false);
  const target = {
    priceListId,
    governorate: cell.governorate,
    isCenter: cell.isCenter,
    originBranchId: numberOrNull(originBranchId),
    fee: ends ? null : Number(fee),
  };
  const save = useSave((effectiveFrom: string | null) =>
    api<{ waits: boolean }>("/prices", { method: "POST", body: { ...target, effectiveFrom } }),
  );
  const errors = fieldErrors(save.error);
  if (save.data?.waits) {
    return (
      <Dialog title="ينتظر موافقة شخص ثانٍ" onClose={onClose}>
        <Notice tone="warn">
          السعر أقل من المسموح، وعلى هذه القائمة تجار. يبقى السعر الحالي حتى يوافق عليه شخص آخر من
          الإدارة العامة من صفحة الأسعار.
        </Notice>
        <Button onClick={onClose}>فهمت</Button>
      </Dialog>
    );
  }
  return (
    <Dialog
      title={`${GOVERNORATES[cell.governorate]}، ${zoneLabel(cell.isCenter)}`}
      description={title}
      onClose={onClose}
    >
      <form
        onSubmit={(event) =>
          save.mutate(startOfDay(formObject(event).from), {
            onSuccess: ({ waits }) => waits || onClose(),
          })
        }
        className="grid gap-4 sm:grid-cols-2"
      >
        <TextField
          label="الأجرة (د.ع)"
          type="number"
          min={0}
          step={250}
          dir="ltr"
          value={ends ? "" : fee}
          disabled={ends}
          onChange={(event) => setFee(event.target.value)}
          required={!ends}
          error={errors.fee}
        />
        <TextField
          label="يسري من"
          name="from"
          type="date"
          min={isoDate(1)}
          hint={`اتركه فارغاً ليسري الآن. الرفع يحتاج إشعار التجار قبل ${PRICE_NOTICE_DAYS} يوماً`}
          error={errors.effectiveFrom}
        />
        <div className="sm:col-span-2">
          <BranchField
            label="من فرع"
            every="كل الفروع"
            value={originBranchId}
            onChange={(event) => setOrigin(event.target.value)}
            error={errors.originBranchId}
          />
        </div>
        {(priceListId !== null || originBranchId !== "") && (
          <div className="sm:col-span-2">
            <CheckLine checked={ends} onChange={setEnds}>
              إنهاء هذا السعر والرجوع إلى المستوى الأعم
            </CheckLine>
          </div>
        )}
        <div className="sm:col-span-2">
          <PriceImpact target={target} ready={ends || fee !== ""} />
        </div>
        <FormActions save={save} label="حفظ السعر" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
