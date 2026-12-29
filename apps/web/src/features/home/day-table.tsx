import type { DayFlow } from "@dahab/shared";
import type { ReactNode } from "react";
import { Panel, PanelTitle } from "@/components/ui";
import { amountText } from "@/lib/format";

/** «بقرار مدير الفرع» نادر، فلا سطر له حتى يحدث */
const ROWS: [keyof DayFlow, string][] = [
  ["created", "شحنات جديدة"],
  ["outForDelivery", "خرجت للتوصيل"],
  ["delivered", "سُلّمت"],
  ["forced", "منها بقرار مدير الفرع"],
  ["failed", "محاولات لم تنجح"],
  ["returned", "راجعة للتجار"],
  ["collected", "المقبوض من الزبائن (د.ع)"],
];

/** اليوم لم ينتهِ وما قبله كامل، فنعرض الرقمين بلا نسبة تغيير تخدع */
export function DayTable({
  data: { flow, previous },
  isToday = true,
  title = isToday ? "أرقام اليوم" : "أرقام اليوم المختار",
  children,
}: {
  data: { flow: DayFlow; previous: DayFlow };
  isToday?: boolean;
  title?: string;
  /** فوق الأرقام */
  children?: ReactNode;
}) {
  return (
    <Panel>
      <PanelTitle>{title}</PanelTitle>
      {children}
      <table className="w-full">
        <thead className="text-xs text-muted">
          <tr>
            <td className="px-5 pt-3" />
            <th scope="col" className="px-2 pt-3 text-start font-medium whitespace-nowrap">
              {isToday ? "حتى الآن" : "اليوم المختار"}
            </th>
            <th scope="col" className="px-5 pt-3 text-start font-medium whitespace-nowrap sm:ps-10">
              {isToday ? "أمس كاملاً" : "اليوم الذي قبله"}
            </th>
          </tr>
        </thead>
        <tbody>
          {ROWS.filter(([key]) => key !== "forced" || flow.forced || previous.forced).map(
            ([key, label]) => (
              <tr key={key} className="border-b border-line last:border-0">
                <th scope="row" className="w-full px-5 py-2.5 text-start font-normal">
                  {label}
                </th>
                <td className="figure px-2 text-base whitespace-nowrap max-sm:text-sm sm:pe-10">
                  {amountText(flow[key])}
                </td>
                <td className="px-5 text-muted tabular-nums sm:ps-10">
                  {amountText(previous[key])}
                </td>
              </tr>
            ),
          )}
        </tbody>
      </table>
    </Panel>
  );
}
