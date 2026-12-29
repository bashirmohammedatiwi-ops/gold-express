"use client";

import clsx from "clsx";
import { AmountField, CheckLine, Panel, PanelTitle } from "@/components/ui";
import type { Amounts } from "./order-values";

const CHOICE =
  "min-h-11 rounded-control px-3.5 py-2 text-start font-semibold sm:text-center sm:flex-1";

/** المبلغ كاملاً أو ثمن البضاعة وحده. من لا يرى الأجرة يكتب المبلغ كاملاً */
export function AmountPanel({
  amounts,
  errors,
  title,
}: {
  amounts: Amounts;
  errors: Record<string, string>;
  title: string;
}) {
  const { isPrepaid, addsFee, fee } = amounts;
  return (
    <Panel>
      <PanelTitle>{title}</PanelTitle>
      <div className="grid gap-4 px-5 pb-5">
        {!isPrepaid && (
          <>
            {amounts.seesFee && (
              <fieldset className="flex gap-1.5 rounded-control bg-sand p-1.5 max-sm:flex-col">
                <legend className="sr-only">ما الذي تكتبه في المبلغ؟</legend>
                {[
                  { adds: false, label: "المبلغ كله مع التوصيل" },
                  { adds: true, label: "ثمن البضاعة، وزد عليه التوصيل" },
                ].map(({ adds, label }) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={addsFee === adds}
                    onClick={() => amounts.setAddsFee(adds)}
                    className={clsx(CHOICE, addsFee === adds && "bg-panel text-link shadow-ticket")}
                  >
                    {label}
                  </button>
                ))}
              </fieldset>
            )}
            <AmountField
              label={addsFee ? "ثمن البضاعة (د.ع)" : "كم يدفع الزبون؟ (د.ع)"}
              name="price"
              min={0}
              value={amounts.price}
              onChange={(event) => amounts.setPrice(event.target.value)}
              error={amounts.amountNote ?? errors.codAmount}
              hint={
                addsFee
                  ? fee === undefined
                    ? "نزيد عليه أجرة التوصيل بعد أن تختار المنطقة"
                    : undefined
                  : "ومعه أجرة التوصيل"
              }
            />
          </>
        )}
        {amounts.feeError && <p className="text-bad">{amounts.feeError.message}</p>}
        <CheckLine checked={isPrepaid} onChange={amounts.setPrepaid}>
          الزبون دفع لي من قبل، فلا يأخذ منه المندوب شيئاً
        </CheckLine>
        {amounts.asksValue && <GoodsValue amounts={amounts} errors={errors} />}
      </div>
    </Panel>
  );
}

/** لازمة لما يزيد مبلغه أو لا مبلغ عليه، واختيارية لغيره */
export const GoodsValue = ({
  amounts,
  errors,
  isOptional = false,
}: {
  amounts: Amounts;
  errors: Record<string, string>;
  isOptional?: boolean;
}) => (
  <AmountField
    label="قيمة البضاعة (د.ع)"
    name="declaredValue"
    min={0}
    required={!isOptional}
    value={amounts.value}
    onChange={(event) => amounts.setValue(event.target.value)}
    error={amounts.valueNote ?? errors.declaredValue}
    hint="نعوضك بها إذا ضاعت أو تلفت"
  />
);
