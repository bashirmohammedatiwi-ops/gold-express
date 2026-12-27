"use client";

import { CARRIER_PAY_WAYS, type CarrierFile, type CarrierPayWay } from "@dahab/shared";
import { HandCoins } from "lucide-react";
import { useState } from "react";
import { RadioCards } from "@/components/radio-cards";
import {
  BigAmount,
  Button,
  FormError,
  fieldErrors,
  Lines,
  Notice,
  Panel,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { whoPays } from "./carrier-words";

const ABOUT: Record<CarrierPayWay, string> = {
  cash: "يدخل صندوقك الآن",
  transfer: "برقم الحوالة",
};
const WAYS = (Object.keys(CARRIER_PAY_WAYS) as CarrierPayWay[]).map((value) => ({
  value,
  label: CARRIER_PAY_WAYS[value],
  about: ABOUT[value],
}));

/** الصافي وتسويته. الزر عليه المبلغ، وإذا تغيّر قبل الضغط يرفضه السيرفر ويُقرأ من جديد */
export function CarrierSettle({
  carrier: { id, net, can: may },
  money,
}: {
  carrier: CarrierFile;
  money: NonNullable<CarrierFile["money"]>;
}) {
  const [way, setWay] = useState<CarrierPayWay>();
  const save = useSave((body: object) => api(`/carriers/${id}/settle`, { method: "POST", body }));
  const errors = fieldErrors(save.error);
  if (net === null) return null;
  const takes = net > 0;
  const hasLines = money.theyOwe !== 0 || money.weOwe !== 0;
  return (
    <Panel>
      <form
        onSubmit={(event) => {
          const { reference } = formObject(event);
          save.mutate({ net, way: takes ? way : null, reference: reference ?? "" });
        }}
        className="flex flex-col gap-4 p-5"
      >
        <BigAmount label={whoPays(net)}>{formatNumber(Math.abs(net))}</BigAmount>
        <Lines
          items={[
            ["عليها لنا", formatNumber(money.theyOwe)],
            ["علينا لها", formatNumber(money.weOwe)],
            ...(money.disputed > 0
              ? ([["موقوف خارجها", formatNumber(money.disputed)]] as const)
              : []),
          ]}
        />
        {money.disputed > 0 && (
          <Notice tone="warn">الموقوف خارج هذه التسوية حتى يُحسم، ولا يوقف غيره.</Notice>
        )}
        {may.settle && hasLines && (
          <>
            {takes && (
              <RadioCards
                title="كيف وصل المبلغ؟"
                name="way"
                options={WAYS}
                chosen={way}
                onChoose={setWay}
                error={errors.way}
              />
            )}
            {takes && way === "transfer" && (
              <TextField
                label="رقم الحوالة"
                name="reference"
                dir="ltr"
                required
                error={errors.reference}
              />
            )}
            {net < 0 && (
              <Notice tone="neutral">تصير دفعة تمر بموافقات دفعات التجار، ثم تُسلَّم لها.</Notice>
            )}
            <FormError error={save.error} />
            <Button type="submit" variant="gold" size="main" busy={save.isPending}>
              <HandCoins aria-hidden className="size-5" />
              {takes
                ? `استلمت ${formatNumber(net)}`
                : net < 0
                  ? `جهّز دفعة ${formatNumber(-net)}`
                  : "أغلق الحسابين، لا مبلغ بينهما"}
            </Button>
          </>
        )}
      </form>
    </Panel>
  );
}
