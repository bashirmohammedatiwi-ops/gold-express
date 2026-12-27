"use client";

import { ADVANCE_VIEW_CODES, ADVANCE_VIEWS, type AdvanceView } from "@dahab/shared";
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
import { AdvanceWork } from "@/features/advances/advance-work";
import { useFilters } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import { advancesQuery } from "@/lib/money-queries";
import { useChosen } from "@/lib/use-chosen";

const DOTS: Record<AdvanceView, DotTone> = {
  requested: "warn",
  approved: "warn",
  open: "good",
  done: "none",
};

/** سلف التجار كلها: طلبات تنتظر الإدارة، وما لم يُصرف، وما يُسدد، وما انتهى */
export default function AdvancesPage() {
  const [filters, setFilters] = useFilters("view", "id");
  const view = ADVANCE_VIEW_CODES.find((code) => code === filters.view) ?? "requested";
  const query = useInfiniteQuery({
    ...advancesQuery({ view }),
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
    <Page title="سلف التجار" download={{ name: "advances", filters: { view } }}>
      <CompanyLimitPanel
        path="advance-limit"
        permission="advances.decide"
        question="السلفة مغلقة. لا تفتحها قبل رأي المحامي"
        about="أكثر ما يبقى على التجار كلهم من سلفهم. بعد تحديده تُفتح لكل تاجر من حسابه"
        effect="خفضه لا يمس سلفة صُرفت، ويمنع صرف غيرها حتى يتسع"
      />
      <div className="flex flex-wrap gap-2.5">
        {ADVANCE_VIEW_CODES.map((code) => (
          <Toggle
            key={code}
            pressed={code === view}
            onChange={() => setFilters({ view: code, id: "" })}
          >
            {ADVANCE_VIEWS[code].label}
          </Toggle>
        ))}
      </div>
      {chosen ? (
        <WorkColumns
          current={chosen.merchantName}
          list={
            <Panel>
              <Picks label="السلف">
                {items.map((item) => (
                  <Pick
                    key={item.id}
                    tone={item.caseId && view === "open" ? "bad" : DOTS[view]}
                    title={item.merchantName}
                    detail={item.branchName}
                    aside={formatNumber(view === "open" ? item.remaining : item.amount)}
                    chosen={item === chosen}
                    onPick={() => setFilters({ id: String(item.id) })}
                  />
                ))}
              </Picks>
              <LoadMore query={query} />
            </Panel>
          }
        >
          <AdvanceWork key={chosen.id} item={chosen} />
        </WorkColumns>
      ) : (
        <Panel>
          <ListState query={query} empty emptyText="لا شيء هنا الآن." />
        </Panel>
      )}
    </Page>
  );
}
