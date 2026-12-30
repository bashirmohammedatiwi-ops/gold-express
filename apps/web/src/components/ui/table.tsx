"use client";

import type { CSSProperties, ReactNode } from "react";
import { formatNumber } from "@/lib/format";
import { Button } from "./button";

/** اسم كل عمود متغير في CSS، يظهر فوق قيمته حين يصير الصف بطاقة على الهاتف */
const columnNames = (head: ReactNode[]): CSSProperties =>
  Object.fromEntries(
    head.map((title, column) => [
      `--column-${column + 1}`,
      typeof title === "string" && title !== "" ? JSON.stringify(title) : "none",
    ]),
  );

/** جدول، وعلى الهاتف كل صف بطاقة: العمود الأول عنوانها، وبجانبه ما عليه data-beside، والباقي تحتهما بأسمائه */
export function Table({
  head,
  foot,
  children,
}: {
  head: ReactNode[];
  /** صف المجاميع */
  foot?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="table-frame relative overflow-x-auto first:rounded-t-panel last:rounded-b-panel">
      <table
        className="table-or-cards w-full"
        style={columnNames(head)}
        data-actions={head.at(-1) === "" || undefined}
      >
        <thead>
          <tr className="bg-sand text-start text-xs text-muted">
            {head.map((title, column) => (
              <th
                // biome-ignore lint/suspicious/noArrayIndexKey: أعمدة الجدول ثابتة الترتيب
                key={column}
                scope="col"
                className="px-4 py-3 text-start font-bold whitespace-nowrap"
              >
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line tabular-nums">{children}</tbody>
        {foot && <tfoot className="border-t-2 border-line bg-sand font-bold">{foot}</tfoot>}
      </table>
    </div>
  );
}

/** تنقل بين صفحات قائمة تُرتب في السيرفر */
export function Pages({
  page,
  size,
  total,
  onChange,
}: {
  page: number;
  size: number;
  total: number;
  onChange: (page: number) => void;
}) {
  const last = Math.max(1, Math.ceil(total / size));
  // صفحة واحدة أمامه كلها، فلا عدد يفيده ولا زر
  if (last === 1) return null;
  return (
    <div className="flex min-h-16 items-center justify-between gap-3 border-t border-line px-5 py-2.5">
      <p className="text-xs text-muted">
        يعرض {formatNumber(Math.min(size, Math.max(0, total - (page - 1) * size)))} من{" "}
        {formatNumber(total)}
      </p>
      <div className="flex gap-1">
        <Button variant="quiet" disabled={page <= 1} onClick={() => onChange(page - 1)}>
          السابق
        </Button>
        <Button variant="quiet" disabled={page >= last} onClick={() => onChange(page + 1)}>
          التالي
        </Button>
      </div>
    </div>
  );
}

export function LoadMore({
  query,
}: {
  query: { hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown };
}) {
  if (!query.hasNextPage) return null;
  return (
    <div className="flex justify-center border-t border-line p-3">
      <Button variant="quiet" busy={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
        عرض المزيد
      </Button>
    </div>
  );
}
