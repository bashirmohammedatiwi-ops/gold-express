"use client";

import { can, type HandoverItem, RETURN_FLAWS } from "@dahab/shared";
import Link from "next/link";
import { useState } from "react";
import { Badge, Pages, Panel, PanelTitle, Table, textLink } from "@/components/ui";
import { amountText } from "@/lib/format";
import { useMe } from "@/lib/queries";

const PAGE_SIZE = 50;

/** ما فيه خلاف أولاً، لأنه ما يُبحث عنه */
export function HandoverItems({ title, items }: { title: string; items: HandoverItem[] }) {
  const [requested, setPage] = useState(1);
  const page = Math.max(1, Math.min(requested, Math.ceil(items.length / PAGE_SIZE)));
  const readable = can(useMe(), "shipments.read");
  const hasAnswers = items.some(({ flaw, note }) => flaw ?? note);
  const sorted = items.toSorted((a, b) => Number(b.flaw !== null) - Number(a.flaw !== null));
  return (
    <Panel>
      <PanelTitle>{title}</PanelTitle>
      <Table
        head={[
          "الشحنة",
          "الزبون",
          "المنطقة",
          "المبلغ (د.ع)",
          ...(hasAnswers ? ["ما قاله التاجر"] : []),
        ]}
      >
        {sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((item) => (
          <tr key={item.number}>
            <td>
              {readable ? (
                <Link prefetch={false} href={`/shipments/${item.number}`} className={textLink}>
                  <bdi dir="ltr">{item.number}</bdi>
                </Link>
              ) : (
                <bdi dir="ltr">{item.number}</bdi>
              )}
            </td>
            <td>{item.recipientName}</td>
            <td>{item.areaName}</td>
            <td className="tabular-nums">{amountText(item.codAmount)}</td>
            {hasAnswers && (
              <td>
                {item.flaw && <Badge tone="bad">{RETURN_FLAWS[item.flaw]}</Badge>}
                {item.note && <span className="block text-xs text-muted">{item.note}</span>}
              </td>
            )}
          </tr>
        ))}
      </Table>
      <Pages page={page} size={PAGE_SIZE} total={items.length} onChange={setPage} />
    </Panel>
  );
}
