"use client";

import { counted, PAYOUT_METHOD_LABELS, type PayoutDetail } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { BranchField, LabelOptions } from "@/components/choices";
import {
  Dialog,
  type DotTone,
  FormActions,
  fieldErrors,
  ListState,
  Pick,
  Picks,
  SearchInput,
  SelectField,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { useSearchText } from "@/lib/filters";
import { formObject, numberOrNull } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { payableQuery } from "@/lib/money-queries";
import { useMoneyReader } from "@/lib/money-reader";
import { useMe, useSave } from "@/lib/queries";

interface Payee {
  merchantId: number;
  merchantName: string;
  available: number;
}
interface Props {
  onDone: (payoutId: number, branchId: number) => void;
  onClose: () => void;
}

/** أولاً لمن، ثم كم وكيف. من صفحة التاجر يبدأ بالثانية */
export function NewPayoutDialog({ payee, ...props }: Props & { payee?: Payee }) {
  const me = useMe();
  const [branchId, setBranchId] = useState(me.branchId);
  const [chosen, setChosen] = useState(payee);
  if (chosen) return <AmountStep payee={chosen} {...props} />;
  return (
    <Dialog title="دفعة جديدة" description="تجار لهم مال جاهز، الأكثر أولاً" onClose={props.onClose}>
      <div className="grid gap-4">
        {me.branchId === null && (
          <BranchField
            value={branchId ?? ""}
            onChange={(event) => setBranchId(numberOrNull(event.target.value))}
          />
        )}
        {branchId !== null && <PayeeList branchId={branchId} onPick={setChosen} />}
      </div>
    </Dialog>
  );
}

const MOST = 20;
const READY: DotTone = "good";

function PayeeList({ branchId, onPick }: { branchId: number; onPick: (payee: Payee) => void }) {
  const search = useSearchText();
  const reader = useMoneyReader();
  const current = !!reader.scope && search.text.trim() === search.settled;
  const query = useQuery({ ...payableQuery(branchId, search.settled, reader), enabled: current });
  const ready =
    current && query.isSuccess && !query.isFetching && !query.isPaused && !query.isPlaceholderData;
  // من له دفعة مفتوحة ينتظرها أولاً
  const found = (ready ? query.data : []).filter(({ openPayoutId }) => openPayoutId === null);
  return (
    <>
      <SearchInput label="اسم التاجر" value={search.text} onChange={search.setText} />
      <Picks label="التجار">
        {found.slice(0, MOST).map((payee) => (
          <Pick
            key={payee.merchantId}
            tone={READY}
            title={payee.merchantName}
            detail={counted(payee.shipments, "shipment")}
            aside={<b className="text-sm text-ink">{formatNumber(payee.available)}</b>}
            chosen={false}
            onPick={() => onPick(payee)}
          />
        ))}
      </Picks>
      {current && (ready || query.isError) ? (
        <ListState
          query={{ ...query, data: undefined }}
          empty={found.length === 0}
          emptyText="لا يوجد تاجر له مال جاهز."
        />
      ) : (
        <p role="status">جارٍ التحقق من التجار…</p>
      )}
    </>
  );
}

function AmountStep({ payee, onDone, onClose }: Props & { payee: Payee }) {
  const expectedUserId = useMe().id;
  const save = useSave(({ amount, method }: Record<string, string>) =>
    api<PayoutDetail>("/payouts", {
      expectedUserId,
      method: "POST",
      body: { merchantId: payee.merchantId, amount: numberOrNull(amount), method },
    }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog
      title={`دفعة ${payee.merchantName}`}
      description={`الجاهز له ${formatNumber(payee.available)}`}
      onClose={onClose}
    >
      <form
        onSubmit={(event) =>
          save.mutate(formObject(event), {
            onSuccess: (payout) => onDone(payout.id, payout.branchId),
          })
        }
        className="grid gap-4"
      >
        <TextField
          label="المبلغ"
          hint="فارغ يعني كل الجاهز. الجزء يُجمع من أقدم الشحنات التي لا تزيد عليه"
          name="amount"
          type="number"
          inputMode="numeric"
          min={1}
          max={payee.available}
          dir="ltr"
          error={errors.amount}
        />
        <SelectField label="كيف يستلمه؟" name="method" error={errors.method}>
          <LabelOptions labels={PAYOUT_METHOD_LABELS} />
        </SelectField>
        <FormActions save={save} label="جهّز الدفعة" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
