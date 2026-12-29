"use client";

import { type FilterValues, saidConditions } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { shipmentTotalsQuery } from "@/lib/queries";
import { listHref, useNameOf } from "./list-filters";
import { countText } from "./list-totals";

/** ما فهمناه من الجملة وكم شحنة فيه، قبل أن يفتح القائمة */
export function Understood({ filters }: { filters: FilterValues }) {
  const { data } = useQuery(shipmentTotalsQuery(filters));
  const said = saidConditions(filters, useNameOf(filters));
  return (
    <Link
      href={listHref(filters)}
      className="mb-2.5 flex min-h-14 items-center gap-3 rounded-control bg-brand-tint px-3.5 py-2.5 hover:brightness-95"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-xs text-muted">فهمتها هكذا</span>
        <b className="block font-semibold">{said.map(({ text }) => text).join("، ")}</b>
      </span>
      {data && <b className="shrink-0 text-link">{countText(data)}</b>}
      <ChevronLeft aria-hidden className="size-5 shrink-0 text-link" />
    </Link>
  );
}
