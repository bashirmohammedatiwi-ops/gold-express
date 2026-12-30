"use client";

import { inOrderWords, OWN_DUE_LABELS, type OwnDue } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { CircleHelp } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { Button, ListState, LoadMore, Panel, PanelTitle, Table, textLink } from "@/components/ui";
import { formatDate, formatNumber } from "@/lib/format";
import { ProblemDialog } from "../help/problem-dialog";
import { useCan, useMember } from "../queries";
import { type DueFilter, ownDuesQuery } from "./queries";

/** المال طلباً طلباً، بالأعمدة الثلاثة نفسها: يدفع الزبون، أجرة التوصيل، الصافي لك */
export function DueRows({
  filter,
  title,
  asks = false,
  emptyText = "لا شيء هنا الآن.",
  merchantId,
}: {
  filter: DueFilter;
  title?: ReactNode;
  /** سطر في كشف: يسأل عن مبلغه */
  asks?: boolean;
  emptyText?: string;
  /** تاجر يقرأ شريكه ماله */
  merchantId?: number;
}) {
  const of = merchantId === undefined ? "" : `/partner/merchants/${merchantId}`;
  const query = useInfiniteQuery(ownDuesQuery(filter, of));
  const [asking, setAsking] = useState<OwnDue>();
  const dues = query.data?.pages.flatMap((page) => page.items) ?? [];
  // كشف من يستلم عن تجار: لكل سطر تاجره
  const isShared = !of && dues.some(({ merchantName }) => merchantName !== null);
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
            of ? "الصافي له" : "الصافي لك",
            // اسمه عنصر لا نص، فيبقى زره في الهاتف بجانب مبلغه ولا يأخذ سطراً
            ...(asks
              ? [
                  <span key="ask" className="sr-only">
                    اسأل عنه
                  </span>,
                ]
              : []),
          ]}
        >
          {dues.map((due) => (
            <tr key={due.id}>
              <td className="max-md:flex-1">
                <About due={due} merchantId={merchantId} />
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
                <td data-beside className="-me-2.5">
                  {due.kind !== "opening" &&
                    due.kind !== "partner_commission" &&
                    due.merchantName === null && (
                      <Button
                        variant="quiet"
                        aria-label={`مبلغ طلب ${due.recipientName ?? due.number} غير صحيح`}
                        onClick={() => setAsking(due)}
                        className="max-md:px-2.5"
                      >
                        <CircleHelp aria-hidden className="size-5 md:hidden" />
                        <span className="max-md:hidden">غير صحيح؟</span>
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
function About({ due, merchantId }: { due: OwnDue; merchantId: number | undefined }) {
  const { isPartner } = useMember();
  /** طلب تاجر آخر في كشفه هو: يجد الشريك صاحبه بالرقم، ويفتحه من عنده */
  const isOthers =
    merchantId === undefined && (due.merchantName !== null || due.kind === "partner_commission");
  const opens = useCan("shipments.read") && due.kind !== "opening" && (!isOthers || isPartner);
  const base = merchantId === undefined ? "/orders" : `/partner/${merchantId}/orders`;
  const href = isOthers ? `/partner?q=${due.number}` : `${base}/${due.number}`;
  const name = due.recipientName ?? (due.number || inOrderWords(OWN_DUE_LABELS[due.kind]));
  const why = due.kind === "delivery" ? null : (due.note ?? inOrderWords(OWN_DUE_LABELS[due.kind]));
  return (
    <>
      {opens && due.number ? (
        <Link href={href} className={textLink}>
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
