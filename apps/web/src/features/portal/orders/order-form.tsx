"use client";

import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { type ReactNode, useState } from "react";
import { GovernorateField, NamedOptions } from "@/components/choices";
import {
  AmountField,
  Button,
  CheckLine,
  FormError,
  fieldErrors,
  More,
  Panel,
  PanelTitle,
  SelectField,
  TextArea,
  TextField,
} from "@/components/ui";
import { OwnCustomerCard } from "@/features/customers/customer-card";
import { type RecipientFieldName, useRecipient } from "@/features/shipments/use-recipient";
import { formObject, numberOrNull } from "@/lib/form";
import { useIsWide } from "@/lib/use-is-wide";
import { useMember } from "../queries";
import { MoneyLines, MoneyWarning } from "./money-lines";
import { type Amounts, bodyOf, type OrderValues, useAmounts } from "./order-values";
import { ownAreasQuery } from "./queries";

type Recipient = ReturnType<typeof useRecipient>;
const EMPTY: OrderValues = { recipient: {}, parcel: {} };

/**
 * الطلب كله في شاشة واحدة: لمن، وبكم. وما لا يلزم كل مرة مطوي تحتهما.
 * المبلغ وما يصل التاجر منه ظاهران وهو يكتب، فلا يفاجئه الكشف.
 */
export function OrderForm({
  start = EMPTY,
  storeId,
  save,
  submitLabel,
  below,
  looksUpCustomer = false,
  onSave,
}: {
  start?: OrderValues;
  storeId: number | null;
  save: { error: Error | null; isPending: boolean };
  submitLabel: string;
  /** تحت زر الحفظ: ماذا يحدث بعده */
  below: ReactNode;
  looksUpCustomer?: boolean;
  onSave: (body: ReturnType<typeof bodyOf>) => void;
}) {
  const { merchantId } = useMember();
  const recipient = useRecipient(start.recipient, merchantId);
  const amounts = useAmounts(start.parcel, {
    storeId,
    areaId: numberOrNull(recipient.texts.areaId),
  });
  const errors = fieldErrors(save.error);
  return (
    <form
      onSubmit={(event) => {
        const fields = formObject(event);
        if (!amounts.amountNote && !amounts.valueNote) onSave(bodyOf(fields, amounts.codAmount));
      }}
      className="grid items-start gap-4.5 lg:grid-cols-[minmax(0,1fr)_21rem]"
    >
      <div className="grid gap-4.5">
        <CustomerPanel recipient={recipient} errors={errors} looksUp={looksUpCustomer} />
        <AmountPanel amounts={amounts} errors={errors} />
        <Panel className="px-5 py-2">
          <More
            label="تفاصيل أخرى (اختياري)"
            open={Object.keys(errors).some((name) => EXTRAS.has(name)) || undefined}
          >
            <Extras start={start} recipient={recipient} amounts={amounts} errors={errors} />
          </More>
        </Panel>
      </div>
      <Panel className="grid gap-4 p-5 lg:sticky lg:top-5">
        <MoneyLines
          paid={amounts.isWritten ? amounts.codAmount : undefined}
          fee={amounts.seesFee ? amounts.fee : null}
        />
        {amounts.isWritten && (
          <MoneyWarning paid={amounts.codAmount} fee={amounts.seesFee ? amounts.fee : null} />
        )}
        <FormError error={save.error} />
        <Button
          type="submit"
          variant="gold"
          size="main"
          disabled={amounts.isWaitingForFee}
          busy={save.isPending}
        >
          {submitLabel}
        </Button>
        <p className="text-center text-xs text-muted">{below}</p>
      </Panel>
    </form>
  );
}

function CustomerPanel({
  recipient: { texts, write, fill },
  errors,
  looksUp,
}: {
  recipient: Recipient;
  errors: Record<string, string>;
  looksUp: boolean;
}) {
  const areas = useQuery(ownAreasQuery).data ?? [];
  const isWide = useIsWide();
  const choices = areas.filter(({ governorate }) => governorate === texts.governorate);
  const field = (name: RecipientFieldName) => ({
    name,
    value: texts[name],
    onChange: (event: { target: { value: string } }) => write({ [name]: event.target.value }),
    error: errors[name],
  });
  return (
    <Panel>
      <PanelTitle>لمن الطلب؟</PanelTitle>
      <div className="grid items-start gap-4 px-5 pb-5 sm:grid-cols-2">
        <TextField
          label="هاتف الزبون"
          {...field("recipientPhone")}
          type="tel"
          dir="ltr"
          placeholder="0770 123 4567"
          required
          autoFocus={isWide && texts.recipientPhone === ""}
        />
        <TextField label="اسم الزبون" {...field("recipientName")} required minLength={2} />
        {looksUp && <OwnCustomerCard phone={texts.recipientPhone} areas={areas} onUse={fill} />}
        <GovernorateField
          value={texts.governorate}
          onChange={(event) => write({ governorate: event.target.value, areaId: "" })}
          error={errors.governorate}
        />
        <SelectField
          label="المنطقة"
          {...field("areaId")}
          disabled={!texts.governorate}
          hint={texts.governorate ? undefined : "اختر المحافظة أولاً"}
          required
        >
          <option value="" disabled>
            اختر
          </option>
          <NamedOptions items={choices} />
        </SelectField>
        <div className="sm:col-span-2">
          <TextField
            label="أقرب نقطة دالة"
            {...field("address")}
            placeholder="مثل: قرب جامع النور، الدار الثالثة"
            required
          />
        </div>
      </div>
    </Panel>
  );
}

const CHOICE =
  "min-h-11 rounded-control px-3.5 py-2 text-start font-semibold sm:text-center sm:flex-1";

/** المبلغ كاملاً أو ثمن البضاعة وحده. من لا يرى الأجرة يكتب المبلغ كاملاً */
function AmountPanel({ amounts, errors }: { amounts: Amounts; errors: Record<string, string> }) {
  const { isPrepaid, addsFee, fee } = amounts;
  return (
    <Panel>
      <PanelTitle>المبلغ</PanelTitle>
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
const GoodsValue = ({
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

const EXTRAS = new Set(["description", "pieces", "recipientPhone2", "reference", "notes"]);
function Extras({
  start,
  recipient: { texts, write },
  amounts,
  errors,
}: {
  start: OrderValues;
  recipient: Recipient;
  amounts: Amounts;
  errors: Record<string, string>;
}) {
  const { allowOpen } = useMember();
  const [opens, setOpens] = useState(start.parcel.allowOpen ?? allowOpen);
  return (
    <div className="grid items-start gap-4 pb-4 sm:grid-cols-2">
      <TextField
        label="ما في الطرد"
        name="description"
        defaultValue={start.parcel.description ?? ""}
        error={errors.description}
      />
      <TextField
        label="عدد القطع"
        name="pieces"
        type="number"
        min={1}
        max={999}
        dir="ltr"
        defaultValue={start.parcel.pieces ?? 1}
        required
        error={errors.pieces}
      />
      <TextField
        label="هاتف ثانٍ للزبون"
        name="recipientPhone2"
        type="tel"
        dir="ltr"
        value={texts.recipientPhone2}
        onChange={(event) => write({ recipientPhone2: event.target.value })}
        error={errors.recipientPhone2}
      />
      <TextField
        label="رقم الوصل عندك"
        name="reference"
        dir="ltr"
        defaultValue={start.reference ?? ""}
        error={errors.reference}
      />
      {!amounts.asksValue && <GoodsValue amounts={amounts} errors={errors} isOptional />}
      <div className="sm:col-span-2">
        <TextArea
          label="ملاحظة للمندوب"
          name="notes"
          rows={2}
          defaultValue={start.parcel.notes ?? ""}
          error={errors.notes}
        />
      </div>
      <label className="flex min-h-11 items-center gap-2.5 sm:col-span-2">
        <input
          type="checkbox"
          name="allowOpen"
          checked={opens}
          onChange={(event) => setOpens(event.target.checked)}
          className="size-5 shrink-0 accent-brand"
        />
        يفتح الزبون الطرد قبل أن يدفع
      </label>
    </div>
  );
}
