"use client";

import { type BranchFilter, shipmentHolder } from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { ButtonLink, Lines, ListState, Pick, Picks, textLink } from "@/components/ui";
import { branchBoardQuery, shipmentsQuery } from "@/lib/queries";
import { useIsWide } from "@/lib/use-is-wide";
import { DecisionFocus } from "./decision-focus";
import { byWeight, CompactDecisions, RestOf } from "./decision-list";
import type { Decision } from "./decisions";

/** ما يظهر من القائمة بطول التفاصيل بجانبها. لا قائمة تُسحب داخل الشاشة */
const NOW = 6;
const FIRST = 3;
/** الفروع أسماء قصيرة، فيُعرض منها أكثر */
const FIRST_BRANCHES = 7;

/** ما لا عناصر له لا يستحق لوحة، وسطره يفتح شاشته */
const hasItems = ({ first, shipments, branches }: Decision): boolean =>
  Boolean(first?.length || shipments || branches);

/** ما ينتظر القرار، وبجانبه أول ما في المختار منه. على الهاتف السطر يفتح شاشته مباشرة */
export function DecisionWork({ items }: { items: Decision[] }) {
  return (
    <DecisionFocus items={items}>{(visible) => <DecisionDesk items={visible} />}</DecisionFocus>
  );
}

function DecisionDesk({ items }: { items: Decision[] }) {
  const isWide = useIsWide();
  const [key, setKey] = useState<string>();
  const sorted = byWeight(items);
  const chosen = sorted.find((item) => item.key === key) ?? sorted.find(hasItems);
  if (!isWide || !chosen) return <CompactDecisions items={items} />;
  // لا نطوي الخطر أو الفرع الذي بلا مدير ولو كثرت التنبيهات.
  const visible = sorted.filter(
    (item, index) => index < NOW || item.tone === "bad" || item.key === "manager",
  );
  const rest = sorted.filter((item) => !visible.includes(item));
  const picks = (some: Decision[]) =>
    some.map((item) => (
      <Pick
        key={item.key}
        tone={item.tone}
        title={item.title}
        detail={item.detail}
        chosen={item === chosen}
        {...(hasItems(item) ? { onPick: () => setKey(item.key) } : { aside: item.action })}
        href={item.href}
      />
    ));
  return (
    <>
      <div className="grid grid-cols-2 items-start gap-1.5 pe-5 pb-5 ps-2.5">
        <Picks label="تحتاج قرارك">{picks(visible)}</Picks>
        <Detail key={chosen.key} decision={chosen} />
      </div>
      <RestOf count={rest.length}>
        <ul aria-label="تحتاج قرارك أيضاً" className="grid grid-cols-2 gap-1.5 pb-3">
          {picks(rest)}
        </ul>
      </RestOf>
    </>
  );
}

const Detail = ({ decision: { title, first, shipments, branches, action, href } }: Props) => (
  <section aria-label="تفاصيل المختار" className="sticky top-5 mt-2.5 rounded-panel bg-sand p-5">
    <h3 className="mb-3 font-display text-lg font-bold">{title}</h3>
    {first && first.length > 0 && <Lines items={first} />}
    {shipments && <FirstShipments filters={shipments} />}
    {branches && <FirstBranches {...branches} />}
    <ButtonLink prefetch={false} href={href} variant="gold" size="main" className="mt-4 w-full">
      {action}
    </ButtonLink>
  </section>
);
interface Props {
  decision: Decision;
}

function FirstShipments({ filters }: { filters: Record<string, string> }) {
  const query = useInfiniteQuery({ ...shipmentsQuery(filters), placeholderData: undefined });
  if (query.isError || query.isPending)
    return <ListState query={{ ...query, data: undefined }} empty={false} emptyText="" />;
  const items = query.data.pages[0]?.items ?? [];
  return (
    items.length > 0 && (
      <Lines
        items={items
          .slice(0, FIRST)
          .map((shipment) => [
            shipment.storeName ?? shipment.merchantName,
            shipmentHolder(shipment),
          ])}
      />
    )
  );
}

function FirstBranches({ show, regionId }: { show: BranchFilter; regionId: string }) {
  const query = useQuery({
    ...branchBoardQuery({ show, regionId, page: 1, size: FIRST_BRANCHES }),
    placeholderData: undefined,
  });
  if (query.isError || query.isPending)
    return <ListState query={{ ...query, data: undefined }} empty={false} emptyText="" />;
  const board = query.data;
  return (
    board && (
      <Lines
        items={board.items.map(({ id, name, managerName }) => [
          <Link
            prefetch={false}
            key={id}
            href={show === "unclosed" ? `/branch-days?branchId=${id}` : `/branches/${id}`}
            className={textLink}
          >
            {name}
          </Link>,
          managerName ?? "بلا مدير",
        ])}
      />
    )
  );
}
