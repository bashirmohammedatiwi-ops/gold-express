"use client";

import {
  type CompanyGoods,
  GOODS_ACTIONS,
  GOODS_KINDS,
  GOODS_STATUSES,
  GOODS_VIEW_LABELS,
  GOODS_VIEWS,
  type GoodsView,
} from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import {
  type DotTone,
  Headline,
  ListState,
  LoadMore,
  Panel,
  Pick,
  Picks,
  Strip,
  Toggle,
  WorkColumns,
} from "@/components/ui";
import { queryString } from "@/lib/api";
import { useFilters } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import { useChosen } from "@/lib/use-chosen";
import { useIsWide } from "@/lib/use-is-wide";
import { companyGoodsQuery } from "@/lib/work-queries";
import { GoodsContent } from "./goods-page";

const EMPTY: Record<GoodsView, string> = {
  stored: "لا بضاعة للشركة تنتظر أن يُقترح لها شيء.",
  deciding: "لا قرار ينتظر الموافقة.",
  doing: "لا قرار ينتظر من ينفذه.",
  awaited: "كل بضاعة الشركة وصلت المخازن.",
  done: "لم تخرج أي بضاعة بعد.",
};

/** بضاعة دفعنا ثمنها: أين هي، وما الذي تنتظره. المختارة تُفتح بجانب القائمة، وعلى الهاتف في صفحتها */
export function GoodsList() {
  const isWide = useIsWide();
  const [filters, setFilters] = useFilters("view", "branchId", "late", "id");
  const view = GOODS_VIEWS.find((code) => code === filters.view) ?? "stored";
  const shown = { view, branchId: filters.branchId, late: filters.late };
  const query = useInfiniteQuery({
    ...companyGoodsQuery(shown),
    placeholderData: keepPreviousData,
  });
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const chosen = useChosen({
    asked: Number(filters.id) || undefined,
    list: JSON.stringify(shown),
    first: query.isPlaceholderData ? undefined : items[0]?.id,
  });
  const list = (
    <Panel>
      {items.length > 0 && (
        <Picks label="بضاعة الشركة">
          {items.map((item) => (
            <Pick
              key={item.id}
              tone={toneOf(item)}
              title={item.merchantName}
              detail={`${GOODS_KINDS[item.kind]}، ${item.storeName ?? item.branchName}، ${stateOf(item)}`}
              aside={formatNumber(item.cost)}
              chosen={isWide && item.id === chosen}
              href={
                isWide
                  ? queryString({ ...filters, view, id: item.id })
                  : `/company-goods/${item.id}`
              }
            />
          ))}
        </Picks>
      )}
      <ListState query={query} empty={items.length === 0} emptyText={EMPTY[view]} />
      <LoadMore query={query} />
    </Panel>
  );
  return (
    <Page
      title="بضاعة الشركة"
      description="دفعنا ثمنها لتاجرها، فلا تخرج إلا بقرار"
      download={{ name: "company-goods", filters: shown }}
      header={
        query.data && (
          <Headline
            value={`${formatNumber(items.length)}${query.hasNextPage ? "+" : ""}`}
            label={GOODS_VIEW_LABELS[view]}
            figures={
              query.hasNextPage
                ? []
                : [{ label: "دفعنا عنها (د.ع)", value: formatNumber(costOf(items)) }]
            }
          />
        )
      }
    >
      <div className="flex flex-wrap gap-2.5">
        <Strip>
          {GOODS_VIEWS.map((code) => (
            <Toggle
              key={code}
              pressed={code === view}
              onChange={() => setFilters({ view: code, late: "", id: "" })}
            >
              {GOODS_VIEW_LABELS[code]}
            </Toggle>
          ))}
        </Strip>
        {view === "stored" && (
          <Toggle
            pressed={filters.late === "true"}
            onChange={() => setFilters({ late: filters.late ? "" : "true", id: "" })}
          >
            بلا قرار منذ شهر
          </Toggle>
        )}
        <BranchFilter
          value={filters.branchId}
          onChange={(branchId) => setFilters({ branchId, id: "" })}
        />
      </div>
      {isWide && chosen !== undefined ? (
        <WorkColumns list={list}>
          <GoodsContent key={chosen} id={chosen} isBesideList />
        </WorkColumns>
      ) : (
        list
      )}
    </Page>
  );
}

const costOf = (items: CompanyGoods[]): number => items.reduce((sum, { cost }) => sum + cost, 0);

function toneOf({ status, lateCaseId }: CompanyGoods): DotTone {
  if (status === "sold" || status === "given" || status === "returned") return "good";
  if (status === "destroyed") return "none";
  return status === "lost" || (status === "awaited" && lateCaseId !== null) ? "bad" : "warn";
}

function stateOf({ status, decision, steps }: CompanyGoods): string {
  if (steps.includes("approve")) return "تنتظر موافقتك";
  if (status === "stored" && decision?.status === "approved") {
    return `وُوفق على ${GOODS_ACTIONS[decision.action]}ها`;
  }
  return GOODS_STATUSES[status];
}
