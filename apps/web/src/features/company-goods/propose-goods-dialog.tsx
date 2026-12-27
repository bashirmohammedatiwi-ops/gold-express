"use client";

import {
  averageOf,
  type CompanyGoodsFile,
  GOODS_QUOTES,
  GOODS_STEPS,
  type GoodsAction,
  goodsPeople,
} from "@dahab/shared";
import { useState } from "react";
import { RadioCards } from "@/components/radio-cards";
import {
  AmountField,
  CheckLine,
  Dialog,
  FormActions,
  fieldErrors,
  Notice,
  TextArea,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";

const ORDER = ["الأول", "الثاني", "الثالث"];

/** يقترحها الفرع، وتقرر الإدارة. السعر أمام متوسط ثلاثة أسعار، فيُعرف متى يحتاج شخصين */
export function ProposeGoodsDialog({
  goods: { id, cost, merchantName, number },
  onClose,
}: {
  goods: CompanyGoodsFile;
  onClose: () => void;
}) {
  const [action, setAction] = useState<GoodsAction>();
  const [state, setState] = useState<"intact" | "damaged">();
  const [isPerishable, setIsPerishable] = useState(false);
  const [quotes, setQuotes] = useState<string[]>(Array(GOODS_QUOTES).fill(""));
  const [price, setPrice] = useState("");
  const isSale = action === "sell";
  const known = quotes.filter(Boolean).map(Number);
  const proposal = {
    ...{ isIntact: state === "intact", isPerishable },
    quotes: isSale ? known : [],
    price: isSale && price ? Number(price) : null,
  };
  const save = useSave((note: string | undefined) =>
    api(`/company-goods/${id}/decisions`, { method: "POST", body: { action, note, ...proposal } }),
  );
  const errors = fieldErrors(save.error);
  const isReady =
    state !== undefined &&
    (action === "destroy" || (isSale && known.length === GOODS_QUOTES && price !== ""));
  return (
    <Dialog
      title={GOODS_STEPS.propose}
      description={`${merchantName}، الشحنة ${number}`}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => save.mutate(formObject(event).note, { onSuccess: onClose })}
        className="grid gap-4"
      >
        <RadioCards
          title="ماذا نفعل بها؟"
          name="action"
          options={[
            { value: "sell", label: "نبيعها", about: "بثلاثة أسعار من السوق" },
            { value: "destroy", label: "نتلفها", about: "بمحضر مصور يوقعه اثنان" },
          ]}
          chosen={action}
          onChoose={setAction}
          error={errors.action}
        />
        {isSale && (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              {quotes.map((quote, index) => (
                <AmountField
                  key={ORDER[index]}
                  label={`السعر ${ORDER[index]}`}
                  min={250}
                  value={quote}
                  onChange={(event) => setQuotes(quotes.with(index, event.target.value))}
                />
              ))}
            </div>
            {errors.quotes && <p className="text-sm text-bad">{errors.quotes}</p>}
            <AmountField
              label="نبيعها بـ، د.ع"
              min={250}
              value={price}
              hint={
                known.length === GOODS_QUOTES &&
                `متوسط الأسعار ${formatNumber(Math.round(averageOf(known)))}`
              }
              onChange={(event) => setPrice(event.target.value)}
              error={errors.price}
            />
          </>
        )}
        <RadioCards
          title="كيف حالتها الآن؟"
          name="state"
          options={[
            { value: "intact", label: "سليمة", about: "تُباع كما هي، وإتلافها يحتاج شخصين" },
            { value: "damaged", label: "متضررة" },
          ]}
          chosen={state}
          onChoose={setState}
          error={errors.isIntact}
        />
        <CheckLine checked={isPerishable} onChange={setIsPerishable}>
          تفسد إذا انتظرت
        </CheckLine>
        <TextArea
          label="السبب، وما فيها من ضرر"
          hint={isSale ? "ومن أين الأسعار الثلاثة" : undefined}
          name="note"
          required
          error={errors.note}
        />
        {isReady && (
          <Notice tone="neutral">
            {goodsPeople({ action, ...proposal }, cost) === 2
              ? "يوافق عليه شخصان في الإدارة العامة."
              : "يوافق عليه شخص في الإدارة العامة."}{" "}
            ولا يستلم ثمنها من اقترح أو وافق.
          </Notice>
        )}
        <FormActions save={save} label="أرسله للموافقة" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
