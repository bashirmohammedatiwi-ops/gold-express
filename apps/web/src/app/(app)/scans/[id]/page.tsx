"use client";

import { SCAN_KIND_LABELS } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { use } from "react";
import { Page } from "@/components/page";
import { Badge, Headline, ListState, Panel, PanelTitle, Table } from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";
import { scanSessionQuery } from "@/lib/work-queries";

const BACK = { href: "/scans", label: "رجوع إلى سجل فحص الباركود" };

export default function ScanSessionPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number(use(params).id);
  const query = useQuery(scanSessionQuery(id));
  const { data: session } = query;
  if (!session) {
    return (
      <Page title="عمل مسح" back={BACK}>
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      </Page>
    );
  }
  const { counters } = session;
  return (
    <Page
      title={SCAN_KIND_LABELS[session.kind]}
      back={BACK}
      description={[session.subject, session.branchName, session.openedByName]
        .filter(Boolean)
        .join("، ")}
      download={{ name: "scan-session", filters: { id } }}
      header={
        <Headline
          value={formatNumber(counters.scanned)}
          label="مُسحت وقُبلت"
          figures={[
            { label: "لم تُمسح", value: formatNumber(counters.missing) },
            { label: "رُفضت وبقيت", value: formatNumber(counters.extra) },
            { label: "بدأ", value: formatMoment(session.openedAt) },
          ]}
        />
      }
    >
      <Panel>
        <PanelTitle>آخر المسحات</PanelTitle>
        {session.scans.length > 0 && (
          <Table head={["الرقم", "النتيجة", "الرسالة", "الوقت"]}>
            {session.scans.map((scan) => (
              <tr key={scan.id}>
                <td className="font-semibold">
                  <bdi dir="ltr">{scan.code}</bdi>
                </td>
                <td>
                  <Badge tone={scan.ok ? "good" : "bad"}>{scan.ok ? "قُبلت" : "رُفضت"}</Badge>
                </td>
                <td>
                  {scan.message}
                  {scan.place && <span className="text-muted">، {scan.place.name}</span>}
                </td>
                <td className="whitespace-nowrap">{formatMoment(scan.at)}</td>
              </tr>
            ))}
          </Table>
        )}
        <ListState query={query} empty={session.scans.length === 0} emptyText="لم تُمسح فيه شحنة." />
      </Panel>
    </Page>
  );
}
