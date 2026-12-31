"use client";

import type { CarrierWaiting } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Truck } from "lucide-react";
import { ButtonLink, IconTile, Panel, Row, Rows } from "@/components/ui";
import { carriersWaitingQuery } from "@/lib/carrier-queries";
import { formatNumber } from "@/lib/format";
import { useMe, useModuleIsOn } from "@/lib/queries";
import { worksAt } from "@/lib/work";

const waitsFor = ({ ready, listed, given, sentBack }: CarrierWaiting): string =>
  [
    ready > 0 && `على الرف ${formatNumber(ready)}`,
    listed > 0 && `في القائمة ${formatNumber(listed)}`,
    given > 0 && `لم تؤكد ${formatNumber(given)}`,
    sentBack > 0 && `تقول إنها أعادت ${formatNumber(sentBack)}`,
  ]
    .filter(Boolean)
    .join("، ");

/** ما بقي معها إلا راجع يُستلم منها */
const isOnlyBack = ({ ready, listed, given }: CarrierWaiting) => ready + listed + given === 0;

/** ما ينتظر كل شركة توصيل في هذا المخزن. بلا شيء لا تظهر البطاقة */
export function StoreCarriers({ branchId }: { branchId: number }) {
  const isOn = useModuleIsOn("carriers");
  const mayWork = worksAt(useMe(), branchId, "shipments.store");
  const query = useQuery({ ...carriersWaitingQuery(branchId), enabled: isOn && mayWork });
  if (!isOn || !mayWork || query.isError) return null;
  const items = query.data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <Panel>
      <Rows>
        {items.map((carrier) => (
          <Row
            key={carrier.id}
            mark={<IconTile icon={Truck} tone="brand" />}
            title={`${isOnlyBack(carrier) ? "استلم الراجع من" : "سلّم"} ${carrier.name}`}
            detail={waitsFor(carrier)}
            aside={
              <ButtonLink
                prefetch={false}
                href={`/carriers/${carrier.id}/give${isOnlyBack(carrier) ? "?way=returns" : ""}`}
              >
                افتحها
              </ButtonLink>
            }
          />
        ))}
      </Rows>
    </Panel>
  );
}
