"use client";

import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { BranchFilter } from "@/components/choices";
import { ListState, Panel, textLink } from "@/components/ui";
import { CourierRatesPanel } from "@/features/work-rules/courier-rates-panel";
import { HolidaysPanel } from "@/features/work-rules/holidays-panel";
import { RuleList } from "@/features/work-rules/rule-list";
import { UrgentWordsPanel } from "@/features/work-rules/urgent-words-panel";
import { WeekendPanel } from "@/features/work-rules/weekend-panel";
import { useFilters } from "@/lib/filters";
import { numberOrNull } from "@/lib/form";
import { useMe } from "@/lib/queries";
import { workRulesQuery } from "@/lib/work-queries";

/** تحت الأرقام كلها على الشاشة الضيقة، فلها رابط من أعلاها */
const DAYS = "days";

/** أرقام الشركة، ولكل فرع أن يختلف في بعضها */
export default function WorkRulesPage() {
  const me = useMe();
  const canWrite = can(me, "work_rules.write");
  const [filters, setFilters] = useFilters("branchId", "group", "changed");
  const branchId = me.branchId ?? numberOrNull(filters.branchId);
  const query = useQuery(workRulesQuery(branchId));
  const { data: view } = query;
  if (!view) {
    return (
      <Panel>
        <ListState query={query} empty={false} emptyText="" />
      </Panel>
    );
  }
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[1.7fr_1fr]">
      <a href={`#${DAYS}`} className={`${textLink} min-h-11 content-center xl:hidden`}>
        أيام العطل، تحت الأرقام
      </a>
      <RuleList
        key={`numbers-${branchId}`}
        branchId={branchId}
        view={view}
        canWrite={canWrite}
        filters={filters}
        onChange={setFilters}
      >
        <BranchFilter
          every="الشركة كلها"
          value={filters.branchId}
          onChange={(next) => setFilters({ branchId: next })}
        />
      </RuleList>
      <div id={DAYS} className="grid scroll-mt-5 gap-5">
        <WeekendPanel
          key={`weekend-${branchId}`}
          branchId={branchId}
          view={view}
          canWrite={canWrite}
        />
        <CourierRatesPanel
          key={`rates-${branchId}`}
          branchId={branchId}
          view={view}
          canWrite={canWrite}
        />
        <HolidaysPanel branchId={branchId} holidays={view.holidays} canWrite={canWrite} />
        {canWrite && branchId === null && <UrgentWordsPanel />}
      </div>
    </div>
  );
}
