"use client";

import { REPORT_GROUPS, type ReportGroup } from "@dahab/shared";
import { ChartColumn } from "lucide-react";
import { Page } from "@/components/page";
import { IconTile, Panel, PanelTitle, Row, Rows } from "@/components/ui";
import { permitted } from "@/lib/nav";
import { REPORT_TABS } from "@/lib/nav-tabs";
import { useMe } from "@/lib/queries";

const GROUPS = Object.entries(REPORT_GROUPS) as [ReportGroup, string][];

/** التقارير تحت الأسئلة التي تجيب عنها. ما ليس لصاحب الحساب لا يُذكر */
export default function ReportsPage() {
  const reports = permitted(useMe(), REPORT_TABS);
  return (
    <Page title="التقارير">
      <div className="grid items-start gap-4.5 xl:grid-cols-2">
        {GROUPS.map(([group, question]) => {
          const answers = reports.filter((report) => report.group === group);
          if (answers.length === 0) return null;
          return (
            <Panel key={group}>
              <PanelTitle>{question}</PanelTitle>
              <Rows>
                {answers.map(({ href, label, about, icon = ChartColumn }) => (
                  <Row
                    key={href}
                    mark={<IconTile icon={icon} tone="brand" />}
                    title={label}
                    detail={about}
                    href={href}
                  />
                ))}
              </Rows>
            </Panel>
          );
        })}
      </div>
    </Page>
  );
}
