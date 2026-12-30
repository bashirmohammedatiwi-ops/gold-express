"use client";

import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { Page } from "@/components/page";
import { ButtonLink } from "@/components/ui";
import { ClosingWork } from "@/features/cash/cash-desk";
import { closingQuery } from "@/lib/money-queries";
import { seesDesk, useMoneyReader } from "@/lib/money-reader";

/** إقفال مضى يومه، يُفتح من الشحنة التي عُدّ نقدها فيه */
export default function ClosingPage() {
  const reader = useMoneyReader();
  const { me, scope } = reader;
  const raw = useParams<{ id: string }>().id;
  const id = Number(raw);
  const allowed =
    !!scope &&
    (seesDesk(me) || can(me, "shipments.carry")) &&
    /^[1-9]\d*$/.test(raw) &&
    id <= 2147483647;
  const query = useQuery({ ...closingQuery(id, reader), enabled: allowed });
  if (!allowed)
    return (
      <Page title="استلام نقد مندوب">
        <p role="alert">تعذّر فتح هذا المحضر ضمن نطاق عملك.</p>
      </Page>
    );
  const closing = query.isSuccess ? query.data : undefined;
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
      <ClosingWork key={JSON.stringify([scope, id])} id={id} />
    </Page>
  );
}
