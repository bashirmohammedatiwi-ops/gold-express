"use client";

import {
  type Area,
  type CustomerAddress,
  type CustomerLookup,
  GOVERNORATES,
  normalizeIraqiMobile,
} from "@dahab/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, EyeOff } from "lucide-react";
import { useState } from "react";
import { Button, FormError, Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { CustomerScore } from "./customer-score";

/** من يسأل: موظفنا عن زبون تاجر، أو التاجر عن زبونه */
interface Asker {
  path: string;
  about: { merchantId?: number };
  /** زبون سبق أن أرسل إليه */
  ownText: string;
  variant: "gold" | "secondary";
}

/** تحت رقم الهاتف عندما يكتمل. النموذج لا ينتظرها، والقسم المطفأ لا يظهر منه شيء */
export function CustomerCard({
  merchantId,
  ...card
}: {
  merchantId: number | undefined;
} & Omit<CardProps, "asker">) {
  if (merchantId === undefined) return null;
  const asker: Asker = {
    path: "/customer-lookups",
    about: { merchantId },
    ownText: "من زبائن التاجر",
    variant: "gold",
  };
  return <AskedCard {...card} asker={asker} />;
}

/** الذهبي في شاشة التاجر لحفظ الطلب */
const HIMSELF: Asker = {
  path: "/merchant-app/customer-lookups",
  about: {},
  ownText: "من زبائنك",
  variant: "secondary",
};
export const OwnCustomerCard = (card: Omit<CardProps, "asker">) => (
  <AskedCard {...card} asker={HIMSELF} />
);

interface CardProps {
  asker: Asker;
  phone: string;
  areas: readonly Pick<Area, "id" | "name">[];
  onUse: (address: CustomerAddress) => void;
}
function AskedCard({ phone: typed, asker, ...card }: CardProps) {
  const phone = normalizeIraqiMobile(typed);
  if (!phone) return null;
  // زبون آخر بطاقة أخرى، فلا يصل إليها جواب متأخر عن الأول
  return <Known key={`${asker.about.merchantId}:${phone}`} {...card} asker={asker} phone={phone} />;
}

function Known({ asker: { path, about, ownText, variant }, phone, areas, onUse }: CardProps) {
  const customer = { ...about, phone };
  const { data: lookup, refetch } = useQuery({
    queryKey: ["customer-lookup", customer],
    queryFn: () => api<CustomerLookup>(path, { method: "POST", body: customer }),
    // كل بحث محسوب على التاجر، فلا يُعاد من نفسه
    staleTime: "static",
    // ورقمه يُستعمل مرة واحدة، فمن كتب الزبون نفسه ثانيةً يبدأ بحثاً جديداً
    gcTime: 0,
    retry: false,
  });
  const accept = useMutation({
    mutationFn: () =>
      api<CustomerAddress[]>(`${path}/${lookup?.id}/acceptance`, {
        method: "POST",
        body: customer,
      }),
    onSuccess: ([first, ...others]) => {
      if (first && others.length === 0) onUse(first);
    },
    // انتهى وقته: اقتراح جديد مكانه، ويوافق عليه إذا أراد
    onError: () => refetch(),
  });
  const [used, setUsed] = useState<CustomerAddress>();
  if (!lookup?.score) return null;
  const { suggestion, score, outcome } = lookup;
  const found = accept.data;
  return (
    <div className="col-span-full grid gap-6 rounded-panel border border-line bg-field px-5 py-3 lg:grid-cols-2 has-[>:nth-child(2)]:py-5">
      <CustomerScore score={score} />
      {suggestion && !found && (
        <div className="flex flex-col items-start gap-3">
          <p className="flex flex-wrap items-center gap-3 text-lg font-bold">
            {GOVERNORATES[suggestion.governorate]}
            {suggestion.areaName && `، ${suggestion.areaName}`}
            <span className="rounded-md bg-brand-tint px-2.5 py-0.5 text-sm text-link">
              {outcome === "own" ? ownText : "زبون مسجل عندنا"}
            </span>
          </p>
          <p className="flex items-center gap-2 text-sm text-muted">
            <EyeOff aria-hidden className="size-4" />
            باقي العنوان مخفي حتى توافق
          </p>
          {!suggestion.wasDelivered && <p className="text-sm">لم يُسلَّم إليه بعد</p>}
          <FormError error={accept.error} />
          <Button variant={variant} busy={accept.isPending} onClick={() => accept.mutate()}>
            <Check aria-hidden className="size-5" />
            {outcome === "own" ? "استعمل بياناته" : "استعمل عنوانه"}
          </Button>
        </div>
      )}
      {found?.length === 0 && <Notice tone="neutral">لم يعد عنوانه متوفراً. اكتبه بيدك</Notice>}
      {found?.length === 1 && (
        <Notice tone="good">امتلأت من طلباته السابقة. راجعها معه قبل الحفظ</Notice>
      )}
      {found && found.length > 1 && (
        <fieldset className="flex flex-col">
          <legend className="font-semibold">أي عنوان؟</legend>
          {found.map((address) => (
            <label
              key={`${address.name}:${address.areaId}:${address.address}`}
              className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-line py-2 last:border-0"
            >
              <input
                type="radio"
                name="customer-address"
                checked={address === used}
                onChange={() => {
                  setUsed(address);
                  onUse(address);
                }}
              />
              <span>
                <b className="block">{address.name ?? "بلا اسم"}</b>
                {placeOf(address, areas)}، {address.address}
                {!address.wasDelivered && (
                  <span className="block text-sm text-muted">لم يُسلَّم إليه بعد</span>
                )}
              </span>
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}

function placeOf({ governorate, areaId }: CustomerAddress, areas: CardProps["areas"]): string {
  const area = areas.find(({ id }) => id === areaId);
  return [GOVERNORATES[governorate], ...(area ? [area.name] : [])].join("، ");
}
