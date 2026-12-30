"use client";

import { type ReactNode, useState } from "react";
import { formatNumber } from "@/lib/format";
import { CheckLine, SearchInput } from "./ui";

/** ما يُرسم معاً. من يبحث يصل إلى الباقي */
const SHOWN = 150;

/** اختيار كثير من قائمة طويلة: بحث، ثم سطر لكل واحد، و«كلها» لما ظهر في البحث */
export function PickList({
  label,
  items,
  chosen,
  onChange,
  filter,
  emptyText,
}: {
  label: string;
  items: readonly { id: number; name: string; detail?: string }[];
  chosen: ReadonlySet<number>;
  onChange: (chosen: ReadonlySet<number>) => void;
  /** فلتر آخر بجانب البحث */
  filter?: ReactNode;
  emptyText: string;
}) {
  const [search, setSearch] = useState("");
  const found = items.filter(({ name }) => name.includes(search.trim()));
  const pick = (ids: readonly number[], on: boolean) =>
    onChange(
      on ? new Set([...chosen, ...ids]) : new Set([...chosen].filter((id) => !ids.includes(id))),
    );
  return (
    <fieldset className="grid min-w-0 gap-2.5">
      <legend className="mb-2 font-semibold">{label}</legend>
      <div className="flex flex-wrap gap-2.5" data-instant>
        <SearchInput label="ابحث بالاسم" value={search} onChange={setSearch} />
        {filter}
      </div>
      {found.length === 0 ? (
        <p className="py-3 text-sm text-muted">
          {search.trim() ? "لا نتيجة بهذا الاسم." : emptyText}
        </p>
      ) : (
        <>
          <div className="rounded-control bg-brand-tint px-3">
            <CheckLine
              checked={found.every(({ id }) => chosen.has(id))}
              onChange={(on) =>
                pick(
                  found.map(({ id }) => id),
                  on,
                )
              }
            >
              كل ما في هذا البحث: {formatNumber(found.length)}
            </CheckLine>
          </div>
          <ul className="max-h-64 overflow-y-auto rounded-control border border-line px-3">
            {found.slice(0, SHOWN).map(({ id, name, detail }) => (
              <li key={id}>
                <CheckLine checked={chosen.has(id)} onChange={(on) => pick([id], on)}>
                  {/* الفراغ يفصل الكلمتين، وبلاه يتصل آخر حرف في الاسم بما بعده */}
                  {name} {detail && <span className="ms-1 text-xs text-muted">{detail}</span>}
                </CheckLine>
              </li>
            ))}
            {found.length > SHOWN && (
              <li className="py-2 text-xs text-muted">
                والباقي {formatNumber(found.length - SHOWN)}: ابحث بالاسم ليظهر
              </li>
            )}
          </ul>
        </>
      )}
    </fieldset>
  );
}
