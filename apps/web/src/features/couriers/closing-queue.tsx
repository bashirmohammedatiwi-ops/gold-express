"use client";

import type { CourierRow } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Page } from "@/components/page";
import { Headline, ListState, Panel, Pick, Picks, SearchInput, WorkColumns } from "@/components/ui";
import type { WorkBranch } from "@/components/with-branch";
import { BoxesToWitness } from "@/features/cash/absent-box";
import { useFilters } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import { useChosen } from "@/lib/use-chosen";
import { useIsWide } from "@/lib/use-is-wide";
import { courierDayQuery, courierRowsQuery } from "@/lib/work-queries";
import { CourierDayView } from "./courier-day-view";
import { awaitsClosing, CourierBadge, isOverdue } from "./courier-state";

/** تُرى كلها بنظرة، فلا يلزم بحث */
const FEW = 12;

function heldText({ held, mustReturn }: CourierRow): string {
  if (held === 0) return "لا شيء معه";
  const all = `معه ${formatNumber(held)}`;
  return mustReturn === 0 ? all : `${all}، منها ${formatNumber(mustReturn)} تعود إلى المخزن`;
}

/** من لم ينتهِ يومه بعد، المتأخر من أمس أولاً. يوم المختار بجانب القائمة، وعلى الهاتف في شاشته */
export function ClosingQueue({ branch: { id, name, back } }: { branch: WorkBranch }) {
  const isWide = useIsWide();
  const query = useQuery(courierRowsQuery(id));
  const [{ courierId }, setFilters] = useFilters("courierId", "branchId");
  const [search, setSearch] = useState("");
  const couriers = query.data ?? [];
  const open = couriers
    .filter(awaitsClosing)
    .toSorted((a, b) => Number(isOverdue(b)) - Number(isOverdue(a)));
  const shown = open.filter(({ courierName }) => courierName.includes(search.trim()));
  // من انتهى يومه الآن يخرج من القائمة، ويبقى جوابه أمام الشاهد حتى يفتح التالي
  const chosen = useChosen({
    asked: courierId || undefined,
    list: String(id),
    first: open[0]?.courierId,
  });
  const list = (
    <Panel>
      {open.length > FEW && (
        <div className="p-3 pb-0">
          <SearchInput label="اسم المندوب" value={search} onChange={setSearch} />
        </div>
      )}
      {shown.length > 0 && (
        <Picks label="لم ينتهِ يومهم">
          {shown.map((courier) => (
            <Pick
              key={courier.courierId}
              tone={isOverdue(courier) ? "bad" : "warn"}
              title={courier.courierName}
              detail={heldText(courier)}
              aside={isOverdue(courier) && <CourierBadge courier={courier} />}
              chosen={isWide && courier.courierId === chosen}
              {...(isWide
                ? { onPick: () => setFilters({ courierId: courier.courierId }) }
                : { href: `/couriers/${courier.courierId}` })}
            />
          ))}
        </Picks>
      )}
      <ListState
        query={query}
        empty={shown.length === 0}
        emptyText={
          search
            ? "لا يوجد مندوب بهذا الاسم هنا."
            : couriers.some(({ state }) => state === "closed")
              ? "انتهى يوم كل المندوبين."
              : "لم يخرج مندوب اليوم، فلا أحد يرجع."
        }
      />
    </Panel>
  );
  return (
    <Page
      title="رجوع المندوبين"
      description={name}
      {...(back && { back })}
      download={{ name: "couriers", filters: { branchId: id } }}
      header={query.data && <Totals couriers={couriers} open={open} />}
    >
      <BoxesToWitness />
      {isWide && chosen ? (
        <WorkColumns list={list}>
          <ChosenDay
            key={chosen}
            courierId={chosen}
            onClosed={() => setFilters({ courierId: chosen })}
          />
        </WorkColumns>
      ) : (
        list
      )}
    </Page>
  );
}

function ChosenDay({ courierId, onClosed }: { courierId: string; onClosed: () => void }) {
  const query = useQuery(courierDayQuery(courierId));
  if (!query.data) {
    return (
      <Panel>
        <ListState query={query} empty={false} emptyText="" />
      </Panel>
    );
  }
  return (
    <>
      <h2 className="text-xl">{query.data.courierName}</h2>
      <CourierDayView
        day={query.data}
        back={`/closing?courierId=${courierId}`}
        onClosed={onClosed}
      />
    </>
  );
}

const Totals = ({ couriers, open }: { couriers: CourierRow[]; open: CourierRow[] }) => (
  <Headline
    value={formatNumber(open.length)}
    label="لم ينتهِ يومهم"
    figures={[
      {
        label: "انتهى يومهم",
        value: formatNumber(couriers.filter(({ state }) => state === "closed").length),
      },
      {
        label: "من أمس وقبله",
        value: formatNumber(open.filter(isOverdue).length),
        isAlert: open.some(isOverdue),
      },
    ]}
  />
);
