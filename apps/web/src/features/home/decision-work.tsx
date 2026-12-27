"use client";

import { shipmentHolder } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ButtonLink, Lines, Pick, Picks } from "@/components/ui";
import { shipmentsQuery } from "@/lib/queries";
import { useIsWide } from "@/lib/use-is-wide";
import { DecisionList } from "./decision-list";
import type { Decision } from "./decisions";

const FIRST = 3;

/** ما ينتظر القرار، وبجانبه أول ما في المختار منه. على الهاتف السطر يفتح شاشته مباشرة */
export function DecisionWork({ items }: { items: Decision[] }) {
  const isWide = useIsWide();
  const [key, setKey] = useState<string>();
  const chosen = items.find((item) => item.key === key) ?? items[0];
  if (!isWide || !chosen) return <DecisionList items={items} withGold />;
  return (
    <div className="grid grid-cols-2 items-start gap-1.5 pe-5 pb-5 ps-2.5">
      <Picks label="تحتاج قرارك">
        {items.map((item) => (
          <Pick
            key={item.key}
            tone={item.tone}
            title={item.title}
            detail={item.detail}
            chosen={item === chosen}
            onPick={() => setKey(item.key)}
            href={item.href}
          />
        ))}
      </Picks>
      <Detail key={chosen.key} decision={chosen} />
    </div>
  );
}

const Detail = ({ decision: { title, detail, first, shipments, action, href } }: Props) => (
  <section aria-label="تفاصيل المختار" className="mt-2.5 rounded-panel bg-sand p-5">
    <h3 className="font-display text-lg font-bold">{title}</h3>
    <p className="mt-1 mb-3 text-muted">{detail}</p>
    {first && first.length > 0 && <Lines items={first} />}
    {shipments && <FirstShipments filters={shipments} />}
    <ButtonLink href={href} variant="gold" size="main" className="mt-4 w-full">
      {action}
    </ButtonLink>
  </section>
);
interface Props {
  decision: Decision;
}

function FirstShipments({ filters }: { filters: Record<string, string> }) {
  const items = useInfiniteQuery(shipmentsQuery(filters)).data?.pages[0]?.items ?? [];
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
