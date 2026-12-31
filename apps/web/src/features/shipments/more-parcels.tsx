"use client";

import { type GoodsAsked, MOST_PARCELS, needsGoodsValue, valueProblem } from "@dahab/shared";
import clsx from "clsx";
import { PackagePlus } from "lucide-react";
import { AmountField, Button, Panel, PanelTitle, TextField } from "@/components/ui";
import { numberOrNull } from "@/lib/form";
import type { MoreParcel, MoreParcels } from "./use-more-parcels";

/**
 * بقية طرود الطلب: مبلغ كل منها وما فيه. الزبون وعنوانه كُتبا مرة، والأجرة واحدة. حقولها بلا name،
 * فلا تختلط بحقول أول طرد.
 */
export function MoreParcelsPanels({
  more,
  asked,
  errors,
  isOwn = false,
}: {
  more: MoreParcels;
  asked: GoodsAsked | undefined;
  errors: Record<string, string>;
  /** يكتبها التاجر: قيمة الغالي والمدفوع لازمة له كما في أول طرد */
  isOwn?: boolean;
}) {
  const { parcels } = more;
  return (
    <>
      {parcels.map((parcel, i) => (
        <Panel key={parcel.id}>
          <PanelTitle
            aside={
              <Button variant="quiet" onClick={() => more.remove(parcel.id)}>
                احذف الطرد {i + 2}
              </Button>
            }
          >
            الطرد {i + 2}
          </PanelTitle>
          <OneParcelFields
            parcel={parcel}
            asked={asked}
            isOwn={isOwn}
            errorOf={(name) => errors[`moreParcels.${i}.${name}`]}
            onWrite={(now) => more.write(parcel.id, now)}
          />
        </Panel>
      ))}
      {parcels.length < MOST_PARCELS - 1 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button variant="secondary" onClick={more.add}>
            <PackagePlus aria-hidden className="size-5" />
            أضف طرداً آخر للزبون نفسه
          </Button>
          <p className="flex-1 basis-60 text-sm text-muted">
            أجرة توصيل واحدة لها كلها، ولكل طرد رقمه وملصقه ومبلغه
          </p>
        </div>
      )}
    </>
  );
}

/** حقول طرد واحد. تُستعمل وحدها حين يزيد طرد على طلب محفوظ */
export function OneParcelFields({
  parcel,
  asked,
  isOwn,
  isAlone = false,
  errorOf,
  onWrite,
}: {
  /** في نافذة، فلا هامش له */
  isAlone?: boolean;
  parcel: MoreParcel;
  asked: GoodsAsked | undefined;
  isOwn: boolean;
  errorOf: (name: keyof MoreParcel) => string | undefined;
  onWrite: (now: Partial<MoreParcel>) => void;
}) {
  const codAmount = Number(parcel.codAmount);
  const isWritten = parcel.codAmount !== "";
  const problem =
    isOwn && isWritten ? valueProblem(codAmount, numberOrNull(parcel.declaredValue)) : null;
  const needsValue =
    isWritten &&
    (problem !== null || (asked !== undefined && needsGoodsValue(asked, { codAmount })));
  const field = (name: Exclude<keyof MoreParcel, "id">) => ({
    value: parcel[name],
    onChange: (event: { target: { value: string } }) => onWrite({ [name]: event.target.value }),
    error: errorOf(name),
  });
  return (
    <div
      className={clsx(
        "grid items-start gap-4 sm:grid-cols-2",
        !isAlone && "px-5 pb-5 xl:grid-cols-4",
      )}
    >
      <AmountField
        label="مبلغ هذا الطرد (د.ع)"
        {...field("codAmount")}
        min={0}
        step={250}
        hint="اكتب 0 إذا كان مدفوعاً"
      />
      {(asked?.value !== "off" || needsValue) && (
        <AmountField
          label={needsValue ? "قيمة البضاعة (د.ع)" : "قيمة البضاعة (اختياري)"}
          {...field("declaredValue")}
          min={0}
          step={250}
          required={needsValue}
          {...(parcel.declaredValue !== "" && problem !== null && { error: problem })}
        />
      )}
      <TextField
        label="عدد القطع"
        type="number"
        min={1}
        max={999}
        dir="ltr"
        required
        {...field("pieces")}
      />
      <TextField label="وصف البضاعة (اختياري)" {...field("description")} />
    </div>
  );
}
