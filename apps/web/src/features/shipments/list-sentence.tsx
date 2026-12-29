"use client";

import { type FilterValues, type ShipmentSummary, saidConditions } from "@dahab/shared";
import { Plus, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui";
import { ConditionsDialog } from "./conditions-dialog";
import { useNameOf } from "./list-filters";

/** ما تعرضه القائمة الآن بجملة تُقرأ، وكل شرط فيها يُلغى وحده */
export function ListSentence({
  filters,
  first,
  onChange,
  children,
}: {
  filters: FilterValues;
  first: ShipmentSummary | undefined;
  onChange: (values: FilterValues) => void;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const said = saidConditions(filters, useNameOf(filters, first));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="font-semibold">{said.length > 0 ? "أعرض الشحنات" : "أعرض كل الشحنات"}</p>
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
      <Button variant="quiet" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Plus aria-hidden className="size-4.5" />
        {said.length > 0 ? "شرط آخر" : "أضف شرطاً"}
      </Button>
      {children}
      {open && (
        <ConditionsDialog filters={filters} onChange={onChange} onClose={() => setOpen(false)} />
      )}
    </div>
  );
}
