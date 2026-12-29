"use client";

import { type GoodsAsked, needsGoodsPhoto, PHOTO_LIMITS } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { ChooseOption, LabelOptions, NamedOptions } from "@/components/choices";
import {
  Button,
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
import { PhotoPicker, usePickedPhotos } from "../photos/photo-picker";
import { useGovernorates, useMember } from "../queries";
import { AmountPanel, GoodsValue } from "./amount-panel";
import { GoodsPanel } from "./goods-panel";
import { MoneyLines, MoneyWarning } from "./money-lines";
import { type Amounts, bodyOf, type GoodsLine, type OrderValues, useAmounts } from "./order-values";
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
  asked,
  onSave,
}: {
  start?: OrderValues;
  storeId: number | null;
  save: { error: Error | null; isPending: boolean };
  submitLabel: string;
  /** تحت زر الحفظ: ماذا يحدث بعده */
  below: ReactNode;
  looksUpCustomer?: boolean;
  /** ما يطلبه فرعنا من البضاعة، لطلب جديد */
  asked?: GoodsAsked | undefined;
  onSave: (body: ReturnType<typeof bodyOf> & { photoIds?: number[] }) => void;
}) {
  const { merchantId, stores } = useMember();
  const recipient = useRecipient(start.recipient, merchantId);
  const amounts = useAmounts(start.parcel, {
    storeId,
    // لكل متجر أجرته، فلا نسأل عنها قبل أن يختاره
    areaId: storeId === null && stores.length > 1 ? null : numberOrNull(recipient.texts.areaId),
    asked,
  });
  const [goods, setGoods] = useState<readonly GoodsLine[]>(start.goods ?? []);
  const picked = usePickedPhotos();
  const errors = fieldErrors(save.error);
  const asksPhoto = asked !== undefined && asked.photo !== "off";
  const needsPhoto =
    asked !== undefined &&
    amounts.isWritten &&
    needsGoodsPhoto(asked, {
      codAmount: amounts.codAmount,
      declaredValue: numberOrNull(amounts.value),
    });
  return (
    <form
      onSubmit={(event) => {
        const fields = formObject(event);
        if (amounts.amountNote || amounts.valueNote) return;
        onSave({
          ...bodyOf(fields, { codAmount: amounts.codAmount, goods }),
          ...(asksPhoto && { photoIds: picked.ids }),
        });
      }}
      className="grid items-start gap-4.5 lg:grid-cols-[minmax(0,1fr)_21rem]"
    >
      <div className="grid gap-4.5">
        <CustomerPanel recipient={recipient} errors={errors} looksUp={looksUpCustomer} />
        <GoodsPanel
          goods={goods}
          error={errors.goods}
          onChange={(next, sums) => {
            setGoods(next);
            amounts.fill(sums);
          }}
        />
        <AmountPanel amounts={amounts} errors={errors} />
        {asksPhoto && (
          <Panel className="grid gap-2 p-5">
            <PhotoPicker
              picked={picked}
              label={`صورة البضاعة${needsPhoto ? "" : " (اختياري)"}`}
              most={PHOTO_LIMITS.perParcel}
            />
            {errors.photoIds ? (
              <p role="alert" className="text-sm text-bad">
                {errors.photoIds}
              </p>
            ) : (
              <p className="text-sm text-muted">تثبت حالها قبل أن نستلمها، فتحفظ حقك إذا تلفت</p>
            )}
          </Panel>
        )}
        <Panel className="px-5 py-2">
          <More
            label="تفاصيل أخرى (اختياري)"
            open={Object.keys(errors).some((name) => EXTRAS.has(name)) || undefined}
          >
            <Extras
              {...{ start, recipient, amounts, errors }}
              describes={goods.length === 0}
              asksValue={asked?.value !== "off"}
            />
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
  const governorates = useGovernorates();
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
        <SelectField
          label="المحافظة"
          name="governorate"
          value={texts.governorate}
          onChange={(event) => write({ governorate: event.target.value, areaId: "" })}
          error={errors.governorate}
          required
        >
          <ChooseOption />
          <LabelOptions labels={governorates} />
        </SelectField>
        <SelectField
          label="المنطقة"
          {...field("areaId")}
          disabled={!texts.governorate}
          hint={texts.governorate ? undefined : "اختر المحافظة أولاً"}
          required
        >
          <ChooseOption />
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

const EXTRAS = new Set(["description", "pieces", "recipientPhone2", "reference", "notes"]);
function Extras({
  start,
  recipient: { texts, write },
  amounts,
  errors,
  describes,
  asksValue,
}: {
  start: OrderValues;
  recipient: Recipient;
  amounts: Amounts;
  errors: Record<string, string>;
  /** من اختار من بضاعته لا يكتب ما في الطرد مرة ثانية */
  describes: boolean;
  asksValue: boolean;
}) {
  const { allowOpen } = useMember();
  const [opens, setOpens] = useState(start.parcel.allowOpen ?? allowOpen);
  return (
    <div className="grid items-start gap-4 pb-4 sm:grid-cols-2">
      {describes && (
        <TextField
          label="ما في الطرد"
          name="description"
          defaultValue={start.goods?.length ? "" : (start.parcel.description ?? "")}
          error={errors.description}
        />
      )}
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
      {asksValue && !amounts.asksValue && (
        <GoodsValue amounts={amounts} errors={errors} isOptional />
      )}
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
