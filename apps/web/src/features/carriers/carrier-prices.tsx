"use client";

import { type CarrierFile, type CarrierPrice, GOVERNORATES, type Governorate } from "@dahab/shared";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { GovernorateField } from "@/components/choices";
import { AmountField, Button, CheckLine, FormError, Panel, PanelTitle } from "@/components/ui";
import { api } from "@/lib/api";
import { useSave } from "@/lib/queries";

/** سطر كما يُكتب: المبلغ نص حتى يُحفظ */
interface Draft {
  key: string;
  governorate: Governorate | "";
  centerFee: string;
  edgeFee: string;
  returnFee: string;
  isRouted: boolean;
}
const FEES = [
  ["centerFee", "عن المركز"],
  ["edgeFee", "عن الأطراف"],
  ["returnFee", "عن الراجع"],
] as const;

const draftOf = (price: CarrierPrice): Draft => ({
  key: price.governorate,
  governorate: price.governorate,
  centerFee: String(price.centerFee),
  edgeFee: String(price.edgeFee),
  returnFee: String(price.returnFee),
  isRouted: price.isRouted,
});
const empty = (): Draft => ({
  key: crypto.randomUUID(),
  ...{ governorate: "", centerFee: "", edgeFee: "", returnFee: "", isRouted: true },
});

/** أجرتها في كل محافظة. ما لم يُكتب هنا لا يُسلَّم لها */
export function CarrierPrices({ carrier }: { carrier: CarrierFile }) {
  const [drafts, setDrafts] = useState<Draft[]>(() =>
    carrier.prices.length > 0 ? carrier.prices.map(draftOf) : [empty()],
  );
  const save = useSave((prices: object[]) =>
    api(`/carriers/${carrier.id}/prices`, { method: "PUT", body: { prices } }),
  );
  const change = (key: string, next: Partial<Draft>) =>
    setDrafts(drafts.map((draft) => (draft.key === key ? { ...draft, ...next } : draft)));
  return (
    <Panel>
      <PanelTitle>أسعارها ومحافظاتها (د.ع)</PanelTitle>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(
            drafts.map(({ key: _, centerFee, edgeFee, returnFee, ...rest }) => ({
              ...rest,
              ...{ centerFee: Number(centerFee), edgeFee: Number(edgeFee) },
              returnFee: Number(returnFee),
            })),
          );
        }}
        className="flex flex-col gap-4 px-5 pb-5"
      >
        {drafts.map((draft) => (
          <fieldset
            key={draft.key}
            className="grid items-start gap-3 border-b border-line pb-4 sm:grid-cols-2 xl:grid-cols-[1.4fr_1fr_1fr_1fr_1.4fr_auto]"
          >
            <legend className="sr-only">
              {draft.governorate ? GOVERNORATES[draft.governorate] : "محافظة جديدة"}
            </legend>
            <GovernorateField
              value={draft.governorate}
              onChange={(event) =>
                change(draft.key, { governorate: event.target.value as Governorate })
              }
            />
            {FEES.map(([name, label]) => (
              <AmountField
                key={name}
                label={label}
                min={0}
                value={draft[name]}
                onChange={(event) => change(draft.key, { [name]: event.target.value })}
              />
            ))}
            <CheckLine
              checked={draft.isRouted}
              onChange={(isRouted) => change(draft.key, { isRouted })}
            >
              يقترحها النظام لها
            </CheckLine>
            <Button
              variant="quiet"
              aria-label="احذف هذه المحافظة"
              className="justify-self-start"
              onClick={() => setDrafts(drafts.filter(({ key }) => key !== draft.key))}
            >
              <X aria-hidden className="size-5" />
              {/* في سطره على الهاتف لا يُعرف ماذا تحذف العلامة وحدها */}
              <span className="sm:hidden">احذف هذه المحافظة</span>
            </Button>
          </fieldset>
        ))}
        <p className="text-xs text-muted">
          السعر الجديد لما يُسلَّم بعده. ما خرج إليها يبقى بسعر يوم خروجه.
        </p>
        <FormError error={save.error} />
        <div className="flex flex-wrap gap-2.5">
          <Button variant="quiet" onClick={() => setDrafts([...drafts, empty()])}>
            <Plus aria-hidden className="size-4" />
            محافظة أخرى
          </Button>
          <Button type="submit" variant="secondary" busy={save.isPending}>
            احفظ الأسعار
          </Button>
        </div>
      </form>
    </Panel>
  );
}
