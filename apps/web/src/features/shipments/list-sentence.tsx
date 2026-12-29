"use client";

import { type FilterValues, type ShipmentSummary, saidConditions } from "@dahab/shared";
import { ListFilterPlus, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui";
import { ConditionsDialog } from "./conditions-dialog";
import { useNameOf } from "./list-filters";

interface Conditions {
  filters: FilterValues;
  onChange: (values: FilterValues) => void;
}

/** ما اختير من الشروط بجملة تُقرأ، وكل واحد منها يُلغى وحده. بلا شرط لا سطر */
export function ListSentence({
  filters,
  first,
  onChange,
  children,
}: Conditions & { first: ShipmentSummary | undefined; children?: ReactNode }) {
  const said = saidConditions(filters, useNameOf(filters, first));
  return (
    <div className="flex flex-wrap items-center gap-2 empty:hidden">
      {said.length > 0 && <p className="font-semibold">أعرض الشحنات</p>}
      {said.length > 0 && (
        <ul className="contents">
          {said.map(({ keys, text }) => (
            <li
              key={keys.join()}
              className="inline-flex min-h-11 items-center rounded-control bg-brand-tint ps-3.5 font-semibold text-link"
            >
              {text}
              <button
                type="button"
                aria-label={`ألغِ الشرط: ${text}`}
                onClick={() => onChange(Object.fromEntries(keys.map((key) => [key, ""])))}
                className="grid size-11 place-items-center rounded-control hover:brightness-90"
              >
                <X aria-hidden className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {children}
    </div>
  );
}

/** مكانه ثابت بجانب «الأعمدة»، كان في القائمة شرط أو لم يكن */
export function AddCondition({ filters, onChange }: Conditions) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <ListFilterPlus aria-hidden className="size-4.5" />
        أضف شرطاً
      </Button>
      {open && (
        <ConditionsDialog filters={filters} onChange={onChange} onClose={() => setOpen(false)} />
      )}
    </>
  );
}
