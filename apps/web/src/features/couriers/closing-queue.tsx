"use client";

import type { CourierRow } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Page } from "@/components/page";
import { Headline, ListState, Panel, PanelTitle, Row, Rows, SearchInput } from "@/components/ui";
import type { WorkBranch } from "@/components/with-branch";
import { BoxesToWitness } from "@/features/cash/absent-box";
import { formatNumber } from "@/lib/format";
import { courierRowsQuery } from "@/lib/work-queries";
import { awaitsClosing, CourierBadge, isOverdue } from "./courier-state";

function heldText({ held, mustReturn }: CourierRow): string {
  if (held === 0) return "لا شيء معه";
  const all = `معه ${formatNumber(held)}`;
  return mustReturn === 0 ? all : `${all}، منها ${formatNumber(mustReturn)} تعود إلى المخزن`;
}

/** من لم يُقفل يومه بعد. المتأخر من أمس أولاً، والواصل يُفتح باسمه */
export function ClosingQueue({ branch: { id, name, back } }: { branch: WorkBranch }) {
  const query = useQuery(courierRowsQuery(id));
  const [search, setSearch] = useState("");
  const couriers = query.data ?? [];
  const open = couriers
    .filter(awaitsClosing)
    .toSorted((a, b) => Number(isOverdue(b)) - Number(isOverdue(a)));
  const closed = couriers.filter(({ state }) => state === "closed").length;
  const shown = open.filter(({ courierName }) => courierName.includes(search.trim()));
  return (
    <Page
      narrow
      title="تأكيد الإقفال"
      description={name}
      {...(back && { back })}
      download={{ name: "couriers", filters: { branchId: id } }}
      header={
        query.data && (
          <Headline
            value={formatNumber(open.length)}
            label="لم يُقفل يومهم"
            figures={[
              { label: "أُقفل اليوم", value: formatNumber(closed) },
              {
                label: "من أمس وقبله",
                value: formatNumber(open.filter(isOverdue).length),
                isAlert: open.some(isOverdue),
              },
            ]}
          />
        )
      }
    >
      <BoxesToWitness />
      <Panel>
        <PanelTitle aside={<SearchInput label="اسم المندوب" value={search} onChange={setSearch} />}>
          من وصل الآن؟
        </PanelTitle>
        <Rows>
          {shown.map((courier) => (
            <Row
              key={courier.courierId}
              href={`/couriers/${courier.courierId}`}
              title={courier.courierName}
              detail={heldText(courier)}
              aside={<CourierBadge courier={courier} />}
            />
          ))}
        </Rows>
        <ListState
          query={query}
          empty={shown.length === 0}
          emptyText={search ? "لا يوجد مندوب بهذا الاسم هنا." : "أُقفل يوم كل المندوبين."}
        />
      </Panel>
    </Page>
  );
}
