"use client";

import { type CourierPay, type CourierRow, ratesText } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { RadioCards } from "@/components/radio-cards";
import {
  AmountField,
  CheckLine,
  Dialog,
  FormActions,
  fieldErrors,
  ListState,
  Notice,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject, numberOrNull } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { courierPayQuery } from "@/lib/money-queries";
import { useMe, useSave } from "@/lib/queries";
import { draftsOf, PlaceRates, ratesOf } from "./place-rates";

const WAYS = [
  { value: "each", label: "عن كل شحنة" },
  { value: "salary", label: "راتب في الشهر" },
  { value: "both", label: "الاثنان" },
] as const;
type Way = (typeof WAYS)[number]["value"];

/** من كُتبت عمولته صفراً يعمل براتب، ولو لم يُكتب راتبه بعد */
const wayOf = ({ commission, rates, pickupPay, salary }: CourierPay): Way => {
  if (commission === 0 && rates.length === 0 && !pickupPay) return "salary";
  return salary === null ? "each" : "both";
};

/** أجر المندوب: عن كل شحنة أو براتب أو الاثنان، ويسري على ما بعده. وكم نقداً يحمل */
export function PayDialog({ courier, onClose }: { courier: CourierRow; onClose: () => void }) {
  const query = useQuery(courierPayQuery(courier.courierId));
  return (
    <Dialog
      title={`أجر ${courier.courierName} وحد نقده`}
      description="يسري على ما يُسلَّم ويُستلم بعد الحفظ. ما استحقه قبله لا يتغير."
      onClose={onClose}
    >
      {courier.main && (
        <Notice tone="neutral">
          يعمل تحت {courier.main.name}، فما يسلّمه عمولته لـ {courier.main.name} وبأرقامه. هذه
          الأرقام تسري حين يعمل وحده.
        </Notice>
      )}
      {query.data ? (
        <PayForm courierId={courier.courierId} pay={query.data} onClose={onClose} />
      ) : (
        <ListState query={query} empty={false} emptyText="" />
      )}
    </Dialog>
  );
}

function PayForm({
  courierId,
  pay,
  onClose,
}: {
  courierId: string;
  pay: CourierPay;
  onClose: () => void;
}) {
  const me = useMe();
  const [way, setWay] = useState(wayOf(pay));
  const [takesAtClosing, setTakesAtClosing] = useState(pay.takesAtClosing);
  const [drafts, setDrafts] = useState(draftsOf(pay.rates));
  const save = useSave((body: object) =>
    api(`/couriers/${courierId}/pay`, { method: "PUT", body }),
  );
  const errors = fieldErrors(save.error);
  const isPaidEach = way !== "salary";
  const branchRates = ratesText(pay.branchRates);
  return (
    <form
      onSubmit={(event) => {
        const { commission, pickupPay, salary, cashLimit } = formObject(event);
        save.mutate(
          {
            commission: isPaidEach ? numberOrNull(commission) : 0,
            pickupPay: isPaidEach ? numberOrNull(pickupPay) : 0,
            rates: isPaidEach ? ratesOf(drafts) : [],
            salary: numberOrNull(salary),
            cashLimit: numberOrNull(cashLimit),
            takesAtClosing,
          },
          { onSuccess: onClose },
        );
      }}
      className="grid gap-4"
    >
      <RadioCards
        title="كيف يُدفع له؟"
        name="way"
        options={WAYS}
        chosen={way}
        onChoose={setWay}
        error={undefined}
      />
      {way !== "each" && (
        <AmountField
          label="راتبه في الشهر (د.ع)"
          name="salary"
          min={1}
          defaultValue={pay.salary ?? ""}
          hint="يُدفع له مع الرواتب، ولا يأخذه من نقد الشحنات"
          error={errors.salary}
        />
      )}
      {isPaidEach && (
        <>
          <TextField
            label="عمولته عن كل تسليم (د.ع)"
            name="commission"
            type="number"
            inputMode="numeric"
            min={0}
            dir="ltr"
            defaultValue={pay.commission ?? ""}
            placeholder={formatNumber(pay.branchCommission)}
            hint={`الفارغ يتبع الفرع: ${formatNumber(pay.branchCommission)}${branchRates ? `، ${branchRates}` : ""}`}
            error={errors.commission}
          />
          <PlaceRates
            title="تختلف بالمكان"
            hint="تغلب الرقم الذي فوقها. والأدق أولاً: المحافظة وجزؤها، ثم المحافظة كلها، ثم الجزء في كل المحافظات."
            drafts={drafts}
            onChange={setDrafts}
            errors={errors}
          />
          <TextField
            label="أجره عن كل شحنة يستلمها من التاجر (د.ع)"
            name="pickupPay"
            type="number"
            inputMode="numeric"
            min={0}
            dir="ltr"
            defaultValue={pay.pickupPay ?? ""}
            placeholder={formatNumber(pay.branchPickupPay)}
            hint={`الفارغ يتبع الفرع: ${formatNumber(pay.branchPickupPay)}`}
            error={errors.pickupPay}
          />
          <CheckLine checked={takesAtClosing} onChange={setTakesAtClosing}>
            يأخذها من نقده حين نستلمه
          </CheckLine>
        </>
      )}
      <TextField
        label="حد نقده"
        name="cashLimit"
        type="number"
        inputMode="numeric"
        min={0}
        dir="ltr"
        defaultValue={pay.cashLimit ?? ""}
        placeholder={formatNumber(pay.branchCashLimit)}
        hint={
          me.isMoving
            ? `ابدأ بالنصف، ${formatNumber(pay.branchCashLimit / 2)}، لأنه يحمل نقد النظامين`
            : `لا يُوزع عليه فوقه. الفارغ يتبع الفرع: ${formatNumber(pay.branchCashLimit)}`
        }
        error={errors.cashLimit}
      />
      <FormActions save={save} label="حفظ" onCancel={onClose} />
    </form>
  );
}
