"use client";

import { COVER_FILTERS } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import { Button, ListState, LoadMore, Panel, Toggle } from "@/components/ui";
import { CoverDialog } from "@/features/covers/cover-dialog";
import { CoverTable } from "@/features/covers/cover-list";
import { coversQuery, useGivesCovers } from "@/features/covers/cover-queries";
import { useFilters } from "@/lib/filters";

/** من يعمل في فرع غير فرعه الآن، ومن يبدأ لاحقاً، ومن انتهى */
export default function CoversPage() {
  const canGive = useGivesCovers();
  const [filters, setFilters] = useFilters("state", "branchId");
  const query = useInfiniteQuery(coversQuery(filters));
  const ending = filters.state === "ending";
  const [isGiving, setGiving] = useState(false);
  const covers = query.data?.pages.flatMap(({ items }) => items) ?? [];
  return (
    <Page
      title="التغطية المؤقتة"
      download={{ name: "covers", filters }}
      actions={
        canGive && (
          <Button variant="gold" onClick={() => setGiving(true)}>
            <Plus aria-hidden className="size-4" />
            تغطية جديدة
          </Button>
        )
      }
    >
      <Panel>
        <div className="flex flex-wrap gap-2.5 border-b border-line p-4">
          <fieldset className="flex min-w-0 flex-wrap gap-2" aria-label="حالة التغطية">
            <Toggle pressed={!filters.state} onChange={() => setFilters({ state: "" })}>
              الكل
            </Toggle>
            {Object.entries(COVER_FILTERS).map(([state, label]) => (
              <Toggle
                key={state}
                pressed={filters.state === state}
                onChange={(on) => setFilters({ state: on ? state : "" })}
              >
                {label}
              </Toggle>
            ))}
          </fieldset>
          <BranchFilter
            value={filters.branchId}
            onChange={(branchId) => setFilters({ branchId })}
          />
        </div>
        {ending && (
          <p className="px-4 pt-3 text-sm text-muted">
            التغطيات السارية فقط. يعمل الموظف حتى نهاية آخر يوم بتوقيت بغداد.
          </p>
        )}
        {covers.length > 0 && <CoverTable covers={covers} />}
        <ListState
          query={query}
          empty={covers.length === 0}
          emptyText={ending ? "لا تغطيات سارية تنتهي اليوم أو غدًا." : "لا تغطيات هنا."}
        />
        <LoadMore query={query} />
      </Panel>
      {canGive && isGiving && <CoverDialog onClose={() => setGiving(false)} />}
    </Page>
  );
}
