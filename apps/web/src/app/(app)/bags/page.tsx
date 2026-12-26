"use client";

import { BAG_STATUS_LABELS, type Bag } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import { SectionTabs } from "@/components/section-tabs";
import {
  Badge,
  Button,
  FormError,
  ListState,
  Panel,
  Table,
  type Tone,
  textLink,
} from "@/components/ui";
import { useStartScan } from "@/features/scan/use-start-scan";
import { BagDialog } from "@/features/trips/bag-dialog";
import { api } from "@/lib/api";
import { useFilters } from "@/lib/filters";
import { formatMoment, formatNumber } from "@/lib/format";
import { STORE_TABS } from "@/lib/nav-tabs";
import { useMe, useSave } from "@/lib/queries";
import { worksAt } from "@/lib/work";
import { bagsQuery } from "@/lib/work-queries";

const TONES: Record<Bag["status"], Tone> = {
  open: "warn",
  sealed: "brand",
  on_trip: "brand",
  opened: "good",
};

export default function BagsPage() {
  const me = useMe();
  const myBranch =
    me.branchId !== null && worksAt(me, me.branchId, "shipments.store") ? me.branchId : null;
  const [filters, setFilters] = useFilters("branchId");
  const query = useQuery(bagsQuery(filters.branchId));
  const bags = query.data ?? [];
  const [adding, setAdding] = useState(false);
  const scan = useStartScan("/bags");
  const unseal = useSave((id: number) => api(`/bags/${id}/unseal`, { method: "POST" }));
  return (
    <Page
      title="الأكياس"
      description="كيس واحد يُمسح بدل كل شحنة فيه"
      header={<SectionTabs label="شاشات العمليات" tabs={STORE_TABS} />}
      download={{ name: "bags", filters }}
      actions={
        myBranch !== null && (
          <Button onClick={() => setAdding(true)}>
            <Plus aria-hidden className="size-4" />
            كيس جديد
          </Button>
        )
      }
    >
      <BranchFilter value={filters.branchId} onChange={(branchId) => setFilters({ branchId })} />
      <FormError error={scan.error ?? unseal.error} />
      <Panel>
        {bags.length > 0 && (
          <Table head={["الكيس", "من", "إلى", "فيه", "الحالة", "فُتح", ""]}>
            {bags.map((bag) => (
              <tr key={bag.id}>
                <td className="font-semibold">
                  <bdi dir="ltr">{bag.code}</bdi>
                </td>
                <td>{bag.fromBranchName}</td>
                <td>{bag.toBranchName}</td>
                <td className="tabular-nums">{formatNumber(bag.count)}</td>
                <td>
                  <Badge tone={TONES[bag.status]}>{BAG_STATUS_LABELS[bag.status]}</Badge>
                </td>
                <td className="whitespace-nowrap">{formatMoment(bag.createdAt)}</td>
                <td className="text-end">
                  {bag.tripId !== null && (
                    <Link href={`/trips/${bag.tripId}`} className={textLink}>
                      رحلة {bag.tripId}
                    </Link>
                  )}
                  {myBranch !== null && bag.status === "open" && (
                    <Button
                      variant="secondary"
                      disabled={scan.isPending}
                      onClick={() => scan.start({ kind: "bag", branchId: myBranch, bagId: bag.id })}
                    >
                      أكمل تعبئته
                    </Button>
                  )}
                  {myBranch !== null && bag.status === "open" && bag.count > 0 && (
                    <Button
                      variant="quiet"
                      disabled={scan.isPending}
                      onClick={() =>
                        scan.start({ kind: "unbag", branchId: myBranch, bagId: bag.id })
                      }
                    >
                      أخرج منه شحنة
                    </Button>
                  )}
                  {myBranch !== null && bag.status === "sealed" && (
                    <Button
                      variant="quiet"
                      disabled={unseal.isPending}
                      onClick={() => unseal.mutate(bag.id)}
                    >
                      افتحه للتعديل
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
        <ListState query={query} empty={bags.length === 0} emptyText="لا توجد أكياس الآن." />
      </Panel>
      {adding && myBranch !== null && (
        <BagDialog
          fromBranchId={myBranch}
          onOpened={(bagId) => scan.start({ kind: "bag", branchId: myBranch, bagId })}
          onClose={() => setAdding(false)}
        />
      )}
    </Page>
  );
}
