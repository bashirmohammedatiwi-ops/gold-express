"use client";

import { can, TRANSFER_KIND_LABELS } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Wallet } from "lucide-react";
import { ButtonLink, IconTile, Panel, Row, Rows } from "@/components/ui";
import { transfersQuery } from "@/lib/money-queries";
import { SEES_CASH } from "@/lib/nav-tabs";
import { useMe } from "@/lib/queries";
import { waitsFor } from "./transfer-list";

/** نقد يخرج أو يصل وينتظر شهادة هذا المستخدم. لا يظهر لغيره */
export function WaitingTransfers({ branchId }: { branchId: number }) {
  const me = useMe();
  // الشاهد يفتح النقل المطلوب منه وحده، ولو لم يملك صلاحية شاشة التوريد العامة.
  const enabled =
    can(me, "couriers.witness") || SEES_CASH.some((permission) => can(me, permission));
  const query = useInfiniteQuery({ ...transfersQuery({ branchId, open: "true" }), enabled });
  if (!enabled || query.isError) return null;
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
            detail={transfer.senderName ? `عدّه ${transfer.senderName}` : "لم يُحدّد المرسل"}
            aside={
              <ButtonLink prefetch={false} href={`/remit/${transfer.id}`}>
                افتحه
              </ButtonLink>
            }
          />
        ))}
      </Rows>
    </Panel>
  );
}
