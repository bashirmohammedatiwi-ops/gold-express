"use client";

import { REPORT_GROUPS, type ReportGroup } from "@dahab/shared";
import { ChartColumn } from "lucide-react";
import { Page } from "@/components/page";
import { IconTile, Panel, PanelTitle, Row, Rows } from "@/components/ui";
import { REPORT_TABS } from "@/lib/nav-tabs";
import { useOpenSection, useSections } from "@/lib/use-sections";

const GROUPS = Object.entries(REPORT_GROUPS) as [ReportGroup, string][];

/** التقارير تحت الأسئلة التي تجيب عنها. ما ليس لصاحب الحساب لا يُذكر */
export default function ReportsPage() {
  const mine = useOpenSection(useSections()).section?.screens ?? [];
  const reports = REPORT_TABS.filter(({ href }) => mine.some((screen) => screen.href === href));
  return (
    <Page title="التقارير" description="ابدأ بسؤالك. كل رقم في التقرير يُضغط فيفتح ما يعدّه.">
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
