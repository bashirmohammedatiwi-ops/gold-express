"use client";

import { can, GOVERNORATES, type Merchant } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { ChooseOption, LabelOptions, NamedOptions } from "@/components/choices";
import { CheckLine, Panel, PanelTitle, SelectField } from "@/components/ui";
import { MerchantPicker } from "@/features/merchants/merchant-picker";
import { useMe } from "@/lib/queries";
import { courierRowsQuery } from "@/lib/work-queries";
import type { Pins } from "./use-pins";

/** ما يُكتب مرة ويبقى لكل وصل بعده */
export function PinsPanel({
  pins,
  errors,
  onMerchant,
  onGovernorate,
}: {
  pins: Pins;
  errors: Record<string, string>;
  onMerchant: (merchant: Merchant | undefined) => void;
  /** يصل إلى الوصل المفتوح أيضاً */
  onGovernorate: (governorate: string) => void;
}) {
  const me = useMe();
  const { merchant, stores, store, set, isHere, courierId } = pins;
  return (
    <Panel>
      <PanelTitle>ثابت لكل وصل</PanelTitle>
      <div className="grid items-start gap-x-4 gap-y-3 px-5 pt-1 pb-5 md:grid-cols-2 xl:grid-cols-4">
        {/* قبل اختياره تأخذ الأسماء المقترحة عرضاً يكفيها، فلا تطول البطاقة وينزل الوصل */}
        <div className={merchant ? undefined : "md:col-span-2"}>
          <MerchantPicker
            value={merchant}
            onChange={onMerchant}
            error={errors.merchantId}
            autoFocus
          />
          {merchant && (
            <CheckLine checked={pins.isMerchantKept} onChange={pins.keepMerchant}>
              يبقى للوصل التالي
            </CheckLine>
          )}
        </div>
        {stores.length > 0 && (
          <SelectField
            label="المتجر"
            value={store?.id ?? ""}
            onChange={(event) => set({ storeId: event.target.value, courierId: "" })}
            required
            autoFocus={!store}
            error={errors.storeId}
          >
            <ChooseOption />
            <NamedOptions items={stores} />
          </SelectField>
        )}
        <SelectField
          label="محافظة كل وصل"
          value={pins.governorate}
          onChange={(event) => onGovernorate(event.target.value)}
        >
          <option value="">تُختار لكل وصل</option>
          <LabelOptions labels={GOVERNORATES} />
        </SelectField>
        {can(me, "shipments.store") && (
          <div className="grid gap-1.5">
            {can(me, "couriers.supervise") && pins.branchId !== undefined && (
              <CourierPin
                branchId={pins.branchId}
                value={courierId}
                onChange={(id) => set({ courierId: id })}
              />
            )}
            <CheckLine
              checked={isHere}
              disabled={courierId !== ""}
              onChange={(on) => set({ isHere: on ? "true" : "" })}
            >
              الطرود أمامي، وتدخل المخزن مع حفظها
            </CheckLine>
          </div>
        )}
      </div>
    </Panel>
  );
}

/** من يعمل اليوم في فرع التاجر */
function CourierPin({
  branchId,
  value,
  onChange,
}: {
  branchId: number;
  value: string;
  onChange: (id: string) => void;
}) {
  const couriers = (useQuery(courierRowsQuery(branchId)).data ?? []).filter(
    ({ isActive, onLeave }) => isActive && !onLeave,
  );
  return (
    <SelectField
      label="تُسند إلى المندوب"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">لا أحد الآن، توزعها الخطة</option>
      {couriers.map(({ courierId, courierName }) => (
        <option key={courierId} value={courierId}>
          {courierName}
        </option>
      ))}
    </SelectField>
  );
}
