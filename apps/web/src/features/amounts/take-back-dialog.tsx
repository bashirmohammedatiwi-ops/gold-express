"use client";

import { CASH_STEP, type Shipment, type TakeBackOffer } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { Dialog, FormActions, fieldErrors, ListState, TextArea, TextField } from "@/components/ui";
import { LabelsLink } from "@/features/shipments/labels-link";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatMoney } from "@/lib/format";
import { useSave } from "@/lib/queries";

/** ندم الزبون على قطعة بعد يوم وجاء بها. خطوة واحدة: ترجع القطعة وثمنها، والباقي له */
export function TakeBackDialog({ shipment, onClose }: { shipment: Shipment; onClose: () => void }) {
  const { number } = shipment;
  const url = `/shipments/${number}/take-back`;
  const [requestId] = useState(() => crypto.randomUUID());
  const query = useQuery({
    queryKey: ["take-back", number],
    queryFn: () => api<TakeBackOffer>(url),
    // قد يُثبَّت عدّ المندوب بين فتحتين، فيتغير من يعيد المبلغ
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const save = useSave((body: object) => api<{ part: string }>(url, { method: "POST", body }));
  const [saved, setSaved] = useState<{ part: string; text: ReactNode }>();
  const errors = fieldErrors(save.error);
  if (saved) {
    return (
      <Dialog title="رجعت القطعة" description={`الشحنة ${number}`} onClose={onClose}>
        <div className="grid gap-4">
          <p>
            رقمها <bdi dir="ltr">{saved.part}</bdi>، وهي راجع في مخزنكم. ألصق عليها ملصقها.
          </p>
          <p>{saved.text}</p>
          <LabelsLink numbers={[saved.part]} onOpen={onClose}>
            اطبع ملصقها
          </LabelsLink>
        </div>
      </Dialog>
    );
  }
  const { data: offer } = query;
  if (!offer || offer.stopped) {
    return (
      <Dialog title="أرجع الزبون قطعة" description={`الشحنة ${number}`} onClose={onClose}>
        {offer ? <p>{offer.stopped}</p> : <ListState query={query} empty={false} emptyText="" />}
      </Dialog>
    );
  }
  const { by, isPrepaid, courierName } = offer;
  return (
    <Dialog
      title="أرجع الزبون قطعة"
      description="القطعة أمامك الآن، والباقي يبقى عند الزبون"
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          const { what, note, ...numbers } = formObject(event);
          const refund = Number(numbers.refund ?? 0);
          const money = formatMoney(refund);
          save.mutate(
            { requestId, what, note, pieces: Number(numbers.pieces), refund, by },
            {
              onSuccess: ({ part }) =>
                setSaved({
                  part,
                  text: isPrepaid
                    ? "مدفوعة مسبقاً، فلا يعود من عندنا مبلغ."
                    : by === "courier"
                      ? `يعيد ${courierName} للزبون ${money}، وتنقص من النقد الذي عليه.`
                      : `${money} أمانة للزبون في صندوق الفرع. وافق على إعادتها في قضايا الشحنة، ثم يصرفها أمين الصندوق.`,
                }),
            },
          );
        }}
        className="grid gap-4"
      >
        <TextField
          label="ما الذي رجع؟"
          name="what"
          placeholder="قميص أزرق"
          required
          error={errors.what}
        />
        <TextField
          label="كم قطعة؟"
          name="pieces"
          type="number"
          min={1}
          max={99}
          defaultValue={1}
          dir="ltr"
          required
          error={errors.pieces ?? errors["back.pieces"]}
        />
        {!isPrepaid && (
          <TextField
            label="ما يعود للزبون (د.ع)"
            name="refund"
            type="number"
            min={CASH_STEP}
            max={shipment.codAmount ?? undefined}
            step={CASH_STEP}
            dir="ltr"
            required
            hint={
              by === "courier"
                ? `يعيده المندوب ${courierName} بيده، فنقدها ما زال عنده`
                : "نقدها وصل الصندوق، فيعيده الفرع"
            }
            error={errors.refund}
          />
        )}
        <TextArea
          label="لماذا رجعت، ومن وافق عند التاجر؟"
          name="note"
          required
          hint="تبقى في سجل الشحنة باسمك"
          error={errors.note}
        />
        <FormActions save={save} label="سجّل رجوعها" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
