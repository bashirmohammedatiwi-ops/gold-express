"use client";

import { can, type Opening } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Page } from "@/components/page";
import { Button, FormError, ListState, Panel } from "@/components/ui";
import { OpeningNight } from "@/features/openings/opening-night";
import { api } from "@/lib/api";
import { openingsQuery } from "@/lib/opening-queries";
import { useMe, useSave } from "@/lib/queries";

/** ليلة نقل فرع هذا الموظف. تُفتح مباشرة، فلا قائمة فيها سطر واحد */
export default function BranchOpeningPage() {
  const me = useMe();
  const query = useQuery(openingsQuery);
  const now = query.data?.find(({ status }) => status === "draft" || status === "signed");
  const start = useSave(() =>
    api<Opening>("/openings", { method: "POST", body: { branchId: me.branchId } }),
  );
  if (now) return <OpeningNight id={now.id} />;
  return (
    <Page narrow title="نقل الفرع">
      <Panel>
        <ListState query={query} empty emptyText="لم يبدأ نقل هذا الفرع بعد." />
        {query.data && me.isMoving && can(me, "openings.prepare") && (
          <div className="flex flex-col items-center gap-3 px-5 pb-8">
            <FormError error={start.error} />
            <Button size="main" busy={start.isPending} onClick={() => start.mutate(undefined)}>
              ابدأ برفع الملفات
            </Button>
          </div>
        )}
      </Panel>
    </Page>
  );
}
