"use client";

import { GOVERNORATES, type Merchant } from "@dahab/shared";
import { RefreshCw } from "lucide-react";
import { ChooseOption, LabelOptions, NamedOptions } from "@/components/choices";
import { Button, CheckLine, Notice, Panel, PanelTitle, SelectField } from "@/components/ui";
import { MerchantPicker } from "@/features/merchants/merchant-picker";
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
  const { merchant, stores, store, set, isHere, courierId } = pins;
  const missingCourier =
    courierId !== "" && !pins.couriers.some((row) => row.courierId === courierId);
  return (
    <Panel>
      <PanelTitle
        aside={
          merchant &&
          !pins.blocked && (
            <span className="rounded-control bg-brand-tint px-2.5 py-1 text-sm font-semibold text-link">
              {courierId ? "تخزين وإسناد" : isHere ? "تخزين عند الحفظ" : "تسجيل فقط"}
            </span>
          )
        }
      >
        ثابت لكل وصل
      </PanelTitle>
      {pins.problem ? (
        <div className="mx-5 mb-3">
          <Notice tone={pins.blocked ? "bad" : "warn"}>
            <div className="flex flex-wrap items-center gap-2">
              <p className="min-w-0 flex-1 basis-56 text-sm">{pins.problem}</p>
              {pins.retry && (
                <Button variant="secondary" busy={pins.loading} onClick={pins.retry}>
                  <RefreshCw aria-hidden className="size-4" />
                  إعادة المحاولة
                </Button>
              )}
              {pins.badAssignment ? (
                <Button variant="secondary" onClick={pins.clearAssignment}>
                  {courierId ? "إلغاء تثبيت المندوب" : "إلغاء تثبيت التخزين"}
                </Button>
              ) : pins.merchantId && !merchant ? (
                <Button variant="secondary" onClick={() => onMerchant(undefined)}>
                  إلغاء تثبيت التاجر
                </Button>
              ) : pins.changedOrigin ? (
                <Button variant="secondary" onClick={pins.reviewOrigin}>
                  إعادة اختيار المنشأ
                </Button>
              ) : pins.storeId && !store ? (
                <Button variant="secondary" onClick={() => set({ storeId: "", courierId: "" })}>
                  إلغاء تثبيت المتجر
                </Button>
              ) : missingCourier ? (
                <Button variant="secondary" onClick={pins.clearAssignment}>
                  إلغاء تثبيت المندوب
                </Button>
              ) : null}
            </div>
          </Notice>
        </div>
      ) : pins.loading ? (
        <p role="status" className="mx-5 mb-3 text-sm text-muted">
          جارٍ التحقق من اختيارات الوصل…
        </p>
      ) : null}
      <div className="grid items-start gap-x-4 gap-y-2 px-4 pt-1 pb-4 sm:gap-y-3 sm:px-5 md:grid-cols-2 xl:grid-cols-4">
        {/* قبل اختياره تأخذ الأسماء المقترحة عرضاً يكفيها، فلا تطول البطاقة وينزل الوصل */}
        {pins.canReadMerchants && (
          <div className={merchant && stores.length ? "min-w-0" : "min-w-0 md:col-span-2"}>
            <MerchantPicker
              scope={pins.scope}
              resolving={pins.resolvingMerchant}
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
        )}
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
        {pins.canStore && (
          <div className="grid gap-1.5">
            {pins.canAssign && (pins.branchId !== undefined || courierId !== "") && (
              <SelectField
                label="تُسند إلى المندوب"
                value={courierId}
                disabled={!courierId && !pins.couriers.length}
                error={errors.courierId}
                hint={
                  !pins.couriersLoading &&
                  !pins.couriersFailed &&
                  !pins.problem &&
                  !pins.couriers.length
                    ? "لا يوجد مندوب متاح اليوم في هذا الفرع."
                    : undefined
                }
                onChange={(event) =>
                  event.target.value
                    ? set({ courierId: event.target.value })
                    : pins.clearAssignment()
                }
              >
                <option value="">
                  {!courierId && pins.couriersLoading
                    ? "جارٍ تحميل المندوبين…"
                    : "لا أحد الآن، توزعها الخطة"}
                </option>
                {missingCourier && (
                  <option disabled value={courierId}>
                    {pins.couriersLoading || pins.loading
                      ? "جارٍ التحقق من المندوب…"
                      : pins.couriersFailed
                        ? "لم يُتحقق من المندوب"
                        : "المندوب المثبّت غير متاح"}
                  </option>
                )}
                {pins.couriers.map(({ courierId: id, courierName }) => (
                  <option key={id} value={id}>
                    {courierName}
                  </option>
                ))}
              </SelectField>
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
