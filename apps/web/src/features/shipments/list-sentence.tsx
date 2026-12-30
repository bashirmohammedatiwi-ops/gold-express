"use client";

import { type FilterValues, type ShipmentSummary, saidConditions } from "@dahab/shared";
import { Inbox, ListFilter, ListFilterPlus, Search, SearchX, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button, StateNote } from "@/components/ui";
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
              className="inline-flex min-h-11 max-w-full items-center rounded-control bg-brand-tint ps-3.5 font-semibold text-link"
            >
              <span className="min-w-0 wrap-anywhere">{text}</span>
              <button
                type="button"
                aria-label={`ألغِ الشرط: ${text}`}
                onClick={() => onChange(Object.fromEntries(keys.map((key) => [key, ""])))}
                className="grid size-11 shrink-0 place-items-center rounded-control hover:brightness-90"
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

/** توسيع البحث دون تبديل الأعمدة أو تعديل البحث المحفوظ. */
export function EmptySearch({
  filters,
  onChange,
  replace,
}: Conditions & { replace: Conditions["onChange"] }) {
  const { q, ...conditions } = filters;
  const filtered = Object.values(conditions).some(Boolean);
  if (!q && !filtered) return <StateNote icon={Inbox} title="لا توجد شحنات في نطاق عملك حالياً." />;
  const both = q && filtered;
  return (
    <StateNote
      icon={SearchX}
      title="لا توجد شحنة بهذه الشروط."
      detail={
        both
          ? "جرّب البحث بالنص وحده أو أبقِ الشروط دون النص."
          : q
            ? "تحقق من رقم الشحنة أو الهاتف، أو جرّب جزءاً من الاسم."
            : "يمكنك إلغاء شرط واحد من أعلى القائمة أو عرض كل الشحنات."
      }
    >
      <div className="flex w-full flex-wrap justify-center gap-2 max-sm:flex-col max-sm:gap-1.5">
        {both && (
          <>
            <Button onClick={() => replace({ q })}>
              <Search aria-hidden className="size-4" />
              ابحث بالنص فقط
            </Button>
            <Button variant="secondary" onClick={() => onChange({ q: "" })}>
              <ListFilter aria-hidden className="size-4" />
              أبقِ الشروط فقط
            </Button>
          </>
        )}
        <Button variant={both ? "quiet" : "secondary"} onClick={() => replace({})}>
          اعرض كل الشحنات
        </Button>
      </div>
    </StateNote>
  );
}
