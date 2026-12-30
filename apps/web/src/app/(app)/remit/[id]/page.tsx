"use client";

import { can, TRANSFER_KIND_LABELS } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { Page } from "@/components/page";
import { TransferWork } from "@/features/transfers/transfer-work";
import { transferQuery } from "@/lib/money-queries";
import { useMoneyReader } from "@/lib/money-reader";

/** الشاهد من المخزن يفتح هذا النقل وحده، ولا يرى شاشة التوريد */
const HOME = { href: "/", label: "رجوع إلى العمل" };

export default function TransferPage() {
  const reader = useMoneyReader();
  const { me } = reader;
  const seesCash = can(me, "cash.receive") || can(me, "cash.approve") || can(me, "money.read");
  const raw = useParams<{ id: string }>().id;
  const id = Number(raw);
  const valid = !!reader.scope && /^[1-9]\d*$/.test(raw) && id <= 2147483647;
  const query = useQuery({ ...transferQuery(id, reader), enabled: valid });
  if (!valid)
    return (
      <Page title="نقل نقد">
        <p role="alert">تعذّر فتح رقم النقل.</p>
      </Page>
    );
  const transfer = query.isSuccess ? query.data : undefined;
  return (
    <Page
      narrow
      title={transfer ? TRANSFER_KIND_LABELS[transfer.kind] : "نقل نقد"}
      description={transfer && `رقم ${id}، ${transfer.branchName}`}
      back={seesCash ? { href: "/remit", label: "رجوع إلى التوريد" } : HOME}
    >
      <TransferWork key={JSON.stringify([id, reader.scope])} id={id} />
    </Page>
  );
}
