"use client";

import { can, type Shares } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { Badge, Button, ListState, Notice, Panel, PanelTitle, Table } from "@/components/ui";
import { zoneLabel } from "@/features/prices/destination-grid";
import { isUpcoming } from "@/features/prices/price-value";
import { SharesDialog } from "@/features/prices/shares-dialog";
import { formatDate, formatNumber } from "@/lib/format";
import { branchesQuery, sharesQuery, useMe } from "@/lib/queries";

export default function PerformancePage() {
  const canWrite = can(useMe(), "prices.write");
  const query = useQuery(sharesQuery);
  const branches = useQuery(branchesQuery).data ?? [];
  const [open, setOpen] = useState(false);
  const rows = standing(query.data ?? []);

  return (
    <>
      <Notice tone="brand">
        الأجرة كلها إيراد الشركة. هذا رقم داخلي لمقارنة عمل الفروع فقط: كم يُحسب من الأجرة للفرع الذي
        يوصل، والباقي للفرع الذي استلم من التاجر. لا يصير ديناً على أحد ولا يظهر على الشحنة.
      </Notice>
      <Panel>
        <PanelTitle
          aside={
            canWrite && (
              <Button onClick={() => setOpen(true)}>
                <Plus aria-hidden className="size-4" />
                قيمة جديدة
              </Button>
            )
          }
        >
          نصيب فرع التوصيل من كل شحنة
        </PanelTitle>
        {rows.length > 0 && (
          <Table head={["الفرع", "الموقع", "يُحسب لفرع التوصيل (د.ع)", "تسري من"]}>
            {rows.map((row) => (
              <tr key={row.id}>
                <td className="font-semibold">
                  {row.branchId === null
                    ? "كل الفروع"
                    : branches.find((b) => b.id === row.branchId)?.name}
                </td>
                <td>{zoneLabel(row.isCenter)}</td>
                <td className="tabular-nums">{formatNumber(row.destinationShare)}</td>
                <td>
                  {formatDate(row.effectiveFrom)}{" "}
                  {isUpcoming(row.effectiveFrom) && <Badge tone="warn">قادمة</Badge>}
                </td>
              </tr>
            ))}
          </Table>
        )}
        <ListState
          query={query}
          empty={rows.length === 0}
          emptyText="لم تُحدد قيمة بعد. الشحنات تعمل بدونها، ويبقى قياس الأداء فارغاً."
        />
      </Panel>
      {open && <SharesDialog onClose={() => setOpen(false)} />}
    </>
  );
}

/** القائمة تصل الأحدث أولاً: نُبقي القادم، وأول ساري لكل فرع وموقع */
function standing(all: Shares[]): Shares[] {
  const seen = new Set<string>();
  return all.filter((row) => {
    if (isUpcoming(row.effectiveFrom)) return true;
    const key = `${row.branchId}:${row.isCenter}`;
    return !seen.has(key) && seen.add(key);
  });
}
