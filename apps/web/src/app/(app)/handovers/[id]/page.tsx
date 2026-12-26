"use client";

import { HANDOVER_KINDS } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { use } from "react";
import { Facts } from "@/components/facts";
import { Page } from "@/components/page";
import { ListState, Notice, Panel } from "@/components/ui";
import { HandoverActions } from "@/features/handovers/handover-actions";
import { HandoverItems } from "@/features/handovers/handover-items";
import { confirmerOf, HandoverBadge } from "@/features/handovers/handover-status";
import { formatMoment, formatNumber } from "@/lib/format";
import { handoverQuery } from "@/lib/work-queries";

const BACK = { href: "/handovers", label: "رجوع إلى كشوف العد" };

export default function HandoverPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number(use(params).id);
  const query = useQuery(handoverQuery(id));
  const { data: handover } = query;
  if (!handover) {
    return (
      <Page title={`كشف ${id}`} back={BACK}>
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      </Page>
    );
  }
  const { kind, merchantName, storeName, note, items, left } = handover;
  return (
    <Page
      title={`${HANDOVER_KINDS[kind]}: ${merchantName}`}
      back={BACK}
      description={
        <>
          كشف {id}
          {storeName && `، ${storeName}`} <HandoverBadge handover={handover} />
        </>
      }
      download={{ name: "handover", filters: { id } }}
    >
      <HandoverActions handover={handover} />
      {note && <Notice tone="warn">{note}</Notice>}
      <Panel>
        <Facts
          items={[
            ["عدد الشحنات", formatNumber(handover.count)],
            ["المندوب", handover.courierName ?? "يُستلم في الفرع"],
            ["بدأه", `${handover.openedByName}، ${formatMoment(handover.openedAt)}`],
            ["أكده", confirmerOf(handover) ?? "لم يؤكده أحد بعد"],
          ]}
        />
      </Panel>
      <HandoverItems title="الشحنات" items={items} />
      {left.length > 0 && <HandoverItems title="بقيت عند التاجر" items={left} />}
    </Page>
  );
}
