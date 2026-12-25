"use client";

import { TRANSFER_KIND_LABELS } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Wallet } from "lucide-react";
import { ButtonLink, IconTile, Panel, Row, Rows } from "@/components/ui";
import { transfersQuery } from "@/lib/money-queries";
import { waitsFor } from "./transfer-list";

/** نقد يخرج أو يصل وينتظر شهادة هذا المستخدم. لا يظهر لغيره */
export function WaitingTransfers({ branchId }: { branchId: number }) {
  const query = useInfiniteQuery(transfersQuery({ branchId, open: "true" }));
  const waiting = (query.data?.pages.flatMap((page) => page.items) ?? []).filter(waitsFor);
  if (waiting.length === 0) return null;
  return (
    <Panel waiting>
      <Rows>
        {waiting.map((transfer) => (
          <Row
            key={transfer.id}
            mark={<IconTile icon={Wallet} tone="warn" />}
            title={`${TRANSFER_KIND_LABELS[transfer.kind]}: ${waitsFor(transfer)}`}
            detail={`عدّه ${transfer.senderName}`}
            aside={<ButtonLink href={`/remit/${transfer.id}`}>افتحه</ButtonLink>}
          />
        ))}
      </Rows>
    </Panel>
  );
}
