"use client";

import { MOST_GOODS_LINES, type OwnGood } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Minus, Plus } from "lucide-react";
import { NamedOptions } from "@/components/choices";
import { Panel, PanelTitle, SelectField } from "@/components/ui";
import { formatMoney, formatNumber } from "@/lib/format";
import { goodsQuery } from "../shop/queries";
import type { GoodsLine } from "./order-values";

const STEP =
  "grid size-11 place-items-center rounded-control bg-brand-tint text-link hover:brightness-95";

/** يختار من بضاعته المحفوظة، فيُكتب ما في الطرد على الملصق وحده ويُجمع ثمنه. من لا قائمة له لا يراها */
export function GoodsPanel({
  goods: lines,
  error,
  onChange,
}: {
  goods: readonly GoodsLine[];
  error: string | undefined;
  onChange: (goods: GoodsLine[], sums: { before: number; after: number }) => void;
}) {
  const known = useQuery(goodsQuery).data ?? [];
  const left = known.filter(
    ({ id, isActive }) => isActive && !lines.some(({ goodId }) => goodId === id),
  );
  if (lines.length === 0 && left.length === 0) return null;
  const change = (next: GoodsLine[]) =>
    onChange(next, { before: sumOf(lines, known), after: sumOf(next, known) });
  const sum = sumOf(lines, known);
  return (
    <Panel>
      <PanelTitle aside={sum > 0 && <b className="tabular-nums">{formatMoney(sum)}</b>}>
        البضاعة
      </PanelTitle>
      <div className="grid gap-4 px-5 pb-5">
        {lines.length > 0 && (
          <ul className="divide-y divide-line border-y border-line">
            {lines.map((line) => (
              <Line
                key={line.goodId}
                line={line}
                onCount={(count) =>
                  change(
                    lines
                      .map((other) => (other === line ? { ...line, count } : other))
                      .filter((other) => other.count > 0),
                  )
                }
              />
            ))}
          </ul>
        )}
        {left.length > 0 && lines.length < MOST_GOODS_LINES && (
          <SelectField
            label={lines.length === 0 ? "ماذا في الطرد؟" : "ومعها"}
            value=""
            onChange={(event) => {
              const good = known.find(({ id }) => String(id) === event.target.value);
              if (good) change([...lines, { goodId: good.id, name: good.name, count: 1 }]);
            }}
            error={error}
          >
            <option value="">اختر من بضاعتك</option>
            <NamedOptions
              items={left.map(({ id, name, price }) => ({
                id,
                name: price === null ? name : `${name} (${formatNumber(price)})`,
              }))}
            />
          </SelectField>
        )}
      </div>
    </Panel>
  );
}

const Line = ({
  line: { name, count },
  onCount,
}: {
  line: GoodsLine;
  onCount: (count: number) => void;
}) => (
  <li className="flex items-center gap-2 py-2">
    <span className="min-w-0 flex-1 font-semibold wrap-anywhere">{name}</span>
    <button
      type="button"
      className={STEP}
      aria-label={count === 1 ? `احذف ${name}` : `أنقص ${name}`}
      onClick={() => onCount(count - 1)}
    >
      <Minus aria-hidden className="size-5" />
    </button>
    <b className="min-w-8 text-center tabular-nums" aria-live="polite">
      {formatNumber(count)}
    </b>
    <button
      type="button"
      className={STEP}
      aria-label={`زد ${name}`}
      onClick={() => onCount(count + 1)}
    >
      <Plus aria-hidden className="size-5" />
    </button>
  </li>
);

/** صفر إذا كان فيها ما لا ثمن له: مجموع ناقص أسوأ من لا مجموع */
function sumOf(lines: readonly GoodsLine[], known: readonly OwnGood[]): number {
  const prices = lines.map(({ goodId, count }) => {
    const price = known.find(({ id }) => id === goodId)?.price;
    return price ? price * count : null;
  });
  return prices.includes(null) ? 0 : prices.reduce<number>((sum, price) => sum + (price ?? 0), 0);
}
