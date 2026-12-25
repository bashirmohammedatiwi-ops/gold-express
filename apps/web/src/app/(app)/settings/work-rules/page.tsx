"use client";

import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { BranchFilter } from "@/components/choices";
import { ListState, Panel } from "@/components/ui";
import { HolidaysPanel } from "@/features/work-rules/holidays-panel";
import { RulesForm } from "@/features/work-rules/rules-form";
import { UrgentWordsPanel } from "@/features/work-rules/urgent-words-panel";
import { useFilters } from "@/lib/filters";
import { numberOrNull } from "@/lib/form";
import { useMe } from "@/lib/queries";
import { workRulesQuery } from "@/lib/work-queries";

/** أرقام الشركة، ولكل فرع أن يختلف في بعضها */
export default function WorkRulesPage() {
  const me = useMe();
  const canWrite = can(me, "work_rules.write");
  const [filters, setFilters] = useFilters("branchId");
  const branchId = me.branchId ?? numberOrNull(filters.branchId);
  const query = useQuery(workRulesQuery(branchId));
  const { data: view } = query;
  return (
    <>
      <div className="flex">
        <BranchFilter
          every="الشركة كلها"
          value={filters.branchId}
          onChange={(next) => setFilters({ branchId: next })}
        />
      </div>
      {view ? (
        <div className="grid items-start gap-5 xl:grid-cols-[1.7fr_1fr]">
          <RulesForm key={branchId} branchId={branchId} view={view} canWrite={canWrite} />
          <div className="grid gap-5">
            <HolidaysPanel branchId={branchId} holidays={view.holidays} canWrite={canWrite} />
            {canWrite && branchId === null && <UrgentWordsPanel />}
          </div>
        </div>
      ) : (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
    </>
  );
}
