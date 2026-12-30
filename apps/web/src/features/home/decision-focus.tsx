"use client";

import { type ReactNode, useState } from "react";
import { Button, Dot } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import type { Decision } from "./decisions";

export const isCourierEmergency = (item: Decision) => item.key === "courier_reports";

const priorities = [
  ["bad", "عاجلة"],
  ["warn", "تحتاج متابعة"],
  ["brand", "للمراجعة"],
] as const;

/** عدد بنود القرار، وليس مجموع الشحنات. لا نعرض قائمة فارغة إذا عولج آخر بند من الأولوية. */
export function DecisionFocus({
  items,
  children,
}: {
  items: Decision[];
  children: (visible: Decision[]) => ReactNode;
}) {
  const [selected, select] = useState<Decision["tone"]>();
  const groups = priorities
    .map(([tone, label]) => ({
      tone,
      label,
      rows: items.filter((item) => item.tone === tone),
    }))
    .filter(({ rows }) => rows.length);
  const active = groups.length > 1 && groups.find(({ tone }) => tone === selected);
  if (selected && !active) select(undefined);
  // يبقى البلاغ أمام المشرف حتى لو وصل وهو يراجع أولوية أخرى.
  // يُحسب مرةً واحدة فقط ضمن أولوّيته الأصلية.
  const visible = active
    ? items.filter((item) => item.tone === active.tone || isCourierEmergency(item))
    : items;
  return (
    <>
      {groups.length > 1 && (
        <fieldset aria-label="حسب الأولوية" className="flex min-w-0 flex-wrap gap-1.5 px-5 pb-3">
          <Button
            variant={active ? "quiet" : "secondary"}
            className="px-3 text-sm"
            aria-pressed={!active}
            onClick={() => select(undefined)}
          >
            الكل {formatNumber(items.length)}
          </Button>
          {groups.map(({ tone, label, rows }) => {
            const chosen = Boolean(active && tone === selected);
            return (
              <Button
                key={tone}
                className="px-3 text-sm"
                variant={chosen ? "secondary" : "quiet"}
                aria-pressed={chosen}
                onClick={() => select(tone)}
              >
                <Dot tone={tone} /> {label} {formatNumber(rows.length)}
              </Button>
            );
          })}
        </fieldset>
      )}
      {children(visible)}
    </>
  );
}
