"use client";

import { EARLY_PAY_VIEW_LABELS, EARLY_PAY_VIEWS, type EarlyPayView } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { CompanyLimitPanel } from "@/components/company-limit-panel";
import { Page } from "@/components/page";
import {
  type DotTone,
  ListState,
  LoadMore,
  Panel,
  Pick,
  Picks,
  Toggle,
  WorkColumns,
} from "@/components/ui";
import { EarlyPayWork } from "@/features/early-pay/early-pay-work";
import { useFilters } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import { earlyPaysQuery } from "@/lib/money-queries";
import { useChosen } from "@/lib/use-chosen";

const DOTS: Record<EarlyPayView, DotTone> = { requested: "warn", paused: "bad", active: "good" };

/** من يُدفع له قبل وصول نقده: طلبات تنتظر الإدارة، وما أوقفه النظام، وما يعمل */
export default function EarlyPayPage() {
  const [filters, setFilters] = useFilters("view", "id");
  const view = EARLY_PAY_VIEWS.find((code) => code === filters.view) ?? "requested";
  const query = useInfiniteQuery({
    ...earlyPaysQuery({ view }),
    placeholderData: keepPreviousData,
  });
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const open = useChosen({
    asked: items.find(({ id }) => String(id) === filters.id)?.id,
    list: view,
    first: query.isPlaceholderData ? undefined : items[0]?.id,
    isGone: (id) => !items.some((item) => item.id === id),
  });
  const chosen = items.find(({ id }) => id === open) ?? items[0];
  return (
    <Page title="الدفع عند التسليم" download={{ name: "early-pays", filters: { view } }}>
      <CompanyLimitPanel
        path="early-pay-limit"
        permission="early_pay.decide"
        question="حدد سقف الشركة حتى يعمل الدفع عند التسليم"
        about="أكثر ما تدفعه الشركة للتجار كلهم قبل أن يصل نقدهم"
        effect="خفضه لا يوقف من يعمل، ويمنع منح سقف جديد فوقه"
      />
      <div className="flex flex-wrap gap-2.5">
        {EARLY_PAY_VIEWS.map((code) => (
          <Toggle
            key={code}
            pressed={code === view}
            onChange={() => setFilters({ view: code, id: "" })}
          >
            {EARLY_PAY_VIEW_LABELS[code]}
          </Toggle>
        ))}
      </div>
      {chosen ? (
        <WorkColumns
          current={chosen.merchantName}
          list={
            <Panel>
              <Picks label="التجار">
                {items.map((item) => (
                  <Pick
                    key={item.id}
                    tone={DOTS[view]}
                    title={item.merchantName}
                    detail={item.branchName}
                    aside={formatNumber(item.ceiling)}
                    chosen={item === chosen}
                    onPick={() => setFilters({ id: String(item.id) })}
                  />
                ))}
              </Picks>
              <LoadMore query={query} />
            </Panel>
          }
        >
          <EarlyPayWork key={chosen.id} item={chosen} />
        </WorkColumns>
      ) : (
        <Panel>
          <ListState query={query} empty emptyText="لا شيء هنا الآن." />
        </Panel>
      )}
    </Page>
  );
}
