"use client";

import { inOrderWords, OWN_DUE_LABELS, type OwnDue } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { Button, ListState, LoadMore, Panel, PanelTitle, Table, textLink } from "@/components/ui";
import { formatDate, formatNumber } from "@/lib/format";
import { ProblemDialog } from "../help/problem-dialog";
import { useCan } from "../queries";
import { type DueFilter, ownDuesQuery } from "./queries";

/** المال طلباً طلباً، بالأعمدة الثلاثة نفسها: يدفع الزبون، أجرة التوصيل، الصافي لك */
export function DueRows({
  filter,
  title,
  asks = false,
  emptyText = "لا شيء هنا الآن.",
}: {
  filter: DueFilter;
  title?: ReactNode;
  /** سطر في كشف: يسأل عن مبلغه */
  asks?: boolean;
  emptyText?: string;
}) {
  const query = useInfiniteQuery(ownDuesQuery(filter));
  const [asking, setAsking] = useState<OwnDue>();
  const dues = query.data?.pages.flatMap((page) => page.items) ?? [];
  // كشف من يستلم عن تجار: لكل سطر تاجره
  const isShared = dues.some(({ merchantName }) => merchantName !== null);
  return (
    <Panel>
      {title && <PanelTitle>{title}</PanelTitle>}
      {dues.length > 0 && (
        <Table
          head={[
            "الطلب",
            ...(isShared ? ["التاجر"] : []),
            "يدفع الزبون",
            "أجرة التوصيل",
            "الصافي لك",
            ...(asks ? [""] : []),
          ]}
        >
          {dues.map((due) => (
            <tr key={due.id}>
              <td className="max-md:flex-1">
                <About due={due} />
              </td>
              {isShared && <td>{due.merchantName}</td>}
              <td className="tabular-nums">{formatNumber(due.cash)}</td>
              <td className="tabular-nums">{formatNumber(due.fee)}</td>
              <td
                data-beside
                className={
                  due.amount < 0 ? "font-bold text-bad tabular-nums" : "font-bold tabular-nums"
                }
              >
                <bdi>{formatNumber(due.amount)}</bdi>
              </td>
              {asks && (
                <td>
                  {due.kind !== "opening" && due.merchantName === null && (
                    <Button
                      variant="quiet"
                      aria-label={`مبلغ طلب ${due.recipientName ?? due.number} غير صحيح`}
                      onClick={() => setAsking(due)}
                    >
                      غير صحيح؟
                    </Button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </Table>
      )}
      <ListState query={query} empty={dues.length === 0} emptyText={emptyText} />
      <LoadMore query={query} />
      {asking && (
        <ProblemDialog
          title={`مبلغ طلب ${asking.recipientName ?? asking.number}`}
          kinds={["wrong_line"]}
          number={asking.number}
          onClose={() => setAsking(undefined)}
        />
      )}
    </Panel>
  );
}

/** المحاسب لا يفتح الطلب نفسه، ففيه هاتف الزبون وعنوانه. والقديم ليس عندنا */
function About({ due }: { due: OwnDue }) {
  const opens = useCan("shipments.read") && due.kind !== "opening" && due.merchantName === null;
  const name = due.recipientName ?? (due.number || inOrderWords(OWN_DUE_LABELS[due.kind]));
  const why = due.kind === "delivery" ? null : (due.note ?? inOrderWords(OWN_DUE_LABELS[due.kind]));
  return (
    <>
      {opens && due.number ? (
        <Link href={`/orders/${due.number}`} className={textLink}>
          {name}
        </Link>
      ) : (
        <span className="font-semibold">{name}</span>
      )}
      <span className="block text-xs text-muted">
        {[why, formatDate(due.at)].filter(Boolean).join("، ")}
      </span>
    </>
  );
}
