"use client";

import { can, type MerchantFile, type PriceListLink } from "@dahab/shared";
import { Pencil } from "lucide-react";
import { useState } from "react";
import { DecisionDialog } from "@/components/decision-dialog";
import { Button, Notice, Panel, PanelTitle } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { PriceListDialog } from "./price-list-dialog";

const GENERAL = "السعر العام";

/** قائمة التاجر الآن، والطلب الذي ينتظر الموافقة إن وُجد */
export function PriceListPanel({ merchant }: { merchant: MerchantFile }) {
  const me = useMe();
  const [open, setOpen] = useState<"change" | "approve" | "reject">();
  const pending = merchant.pendingPriceList;
  const close = () => setOpen(undefined);
  return (
    <Panel>
      <PanelTitle
        aside={
          can(me, "prices.write") &&
          !pending && (
            <Button variant="secondary" onClick={() => setOpen("change")}>
              <Pencil aria-hidden className="size-4" />
              تغيير القائمة
            </Button>
          )
        }
      >
        قائمة أسعاره: {merchant.priceListName ?? GENERAL}
      </PanelTitle>
      {pending && <Pending link={pending} onDecide={setOpen} />}
      {open === "change" && <PriceListDialog merchant={merchant} onClose={close} />}
      {pending && (open === "approve" || open === "reject") && (
        <DecisionDialog
          path={`/merchants/${merchant.id}/price-list/decision`}
          subject="القائمة"
          description={`نقل ${merchant.name} إلى ${pending.priceListName ?? GENERAL}، طلبه ${pending.preparedByName}`}
          effect="تسري القائمة على شحناته الجديدة فقط."
          approve={open === "approve"}
          onClose={close}
        />
      )}
    </Panel>
  );
}

function Pending({
  link,
  onDecide,
}: {
  link: PriceListLink;
  onDecide: (decision: "approve" | "reject") => void;
}) {
  return (
    <div className="grid gap-3 p-5">
      <Notice tone="warn">
        طلب {link.preparedByName} نقله إلى {link.priceListName ?? GENERAL} في{" "}
        {formatDateTime(link.preparedAt)}. السبب: {link.reason}
        {link.needsCompany && (
          <span className="block">
            فيها سعر أقل من المسموح أو وجهة بلا حد، فتوافق عليها الإدارة العامة.
          </span>
        )}
      </Notice>
      <div className="flex gap-2.5">
        {link.can.approve && <Button onClick={() => onDecide("approve")}>موافقة</Button>}
        {link.can.reject && (
          <Button variant="secondary" onClick={() => onDecide("reject")}>
            رفض
          </Button>
        )}
      </div>
    </div>
  );
}
