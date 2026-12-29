"use client";

import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { Page } from "@/components/page";
import { ButtonLink } from "@/components/ui";
import { ClosingWork } from "@/features/cash/cash-desk";
import { closingQuery } from "@/lib/money-queries";
import { useMe } from "@/lib/queries";

/** إقفال مضى يومه، يُفتح من الشحنة التي عُدّ نقدها فيه */
export default function ClosingPage() {
  const me = useMe();
  const id = Number(useParams<{ id: string }>().id);
  const closing = useQuery(closingQuery(id)).data;
  return (
    <Page
      narrow
      title={closing ? `نقد ${closing.courierName}` : "استلام نقد مندوب"}
      description={`استلام نقد رقم ${id}`}
      {...(can(me, "cash.receive") && { back: { href: "/cash", label: "رجوع إلى نقد المندوبين" } })}
      actions={
        closing &&
        can(me, "shipments.read") && (
          <ButtonLink href={`/shipments?closingId=${id}`}>شحناته</ButtonLink>
        )
      }
    >
      <ClosingWork id={id} />
    </Page>
  );
}
