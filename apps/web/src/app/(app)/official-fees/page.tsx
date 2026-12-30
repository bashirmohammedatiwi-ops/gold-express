"use client";

import { can, officialFeeTotals } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Page } from "@/components/page";
import { ListState, Panel, Pick, Picks, WorkColumns } from "@/components/ui";
import { FeeMonth } from "@/features/official-fees/fee-month";
import { FeesPanel } from "@/features/official-fees/fees-panel";
import { formatMoney, formatMonth } from "@/lib/format";
import { officialFeesQuery } from "@/lib/money-queries";
import { useMoneyReader } from "@/lib/money-reader";
import { useMe } from "@/lib/queries";

/** كم تأخذ الدولة من أجورنا كل شهر، وكم يبقى */
export default function OfficialFeesPage() {
  const me = useMe();
  const query = useQuery(officialFeesQuery(useMoneyReader()));
  const [picked, setPicked] = useState<string>();
  const months = query.isSuccess ? query.data.months : [];
  const chosen = months.find(({ month }) => month === picked) ?? months[0];
  return (
    <Page title="الرسوم الرسمية" download={query.isSuccess ? { name: "official-fees" } : undefined}>
      {query.data && chosen ? (
        <WorkColumns
          current={formatMonth(chosen.month)}
          list={
            <Panel>
              <Picks label="الأشهر">
                {months.map((month) => (
                  <Pick
                    key={month.month}
                    tone="brand"
                    title={formatMonth(month.month)}
                    aside={formatMoney(officialFeeTotals(month).owed)}
                    chosen={month === chosen}
                    onPick={() => setPicked(month.month)}
                  />
                ))}
              </Picks>
            </Panel>
          }
        >
          <FeeMonth month={chosen} />
          <FeesPanel fees={query.data.fees} canWrite={can(me, "prices.write")} />
        </WorkColumns>
      ) : (
        <Panel>
          <ListState query={{ ...query, data: undefined }} empty={false} emptyText="" />
        </Panel>
      )}
    </Page>
  );
}
