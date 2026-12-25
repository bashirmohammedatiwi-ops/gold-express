"use client";

import { can, TRANSFER_KIND_LABELS } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { Page } from "@/components/page";
import { TransferWork } from "@/features/transfers/transfer-work";
import { transferQuery } from "@/lib/money-queries";
import { useMe } from "@/lib/queries";

/** الشاهد من المخزن يفتح هذا النقل وحده، ولا يرى شاشة التوريد */
const HOME = { href: "/", label: "رجوع إلى العمل" };

export default function TransferPage() {
  const me = useMe();
  const seesCash = can(me, "cash.receive") || can(me, "cash.approve") || can(me, "money.read");
  const id = Number(useParams<{ id: string }>().id);
  const transfer = useQuery(transferQuery(id)).data;
  return (
    <Page
      narrow
      title={transfer ? TRANSFER_KIND_LABELS[transfer.kind] : "نقل نقد"}
      description={transfer && `رقم ${id}، ${transfer.branchName}`}
      back={seesCash ? { href: "/remit", label: "رجوع إلى التوريد" } : HOME}
    >
      <TransferWork id={id} />
    </Page>
  );
}
