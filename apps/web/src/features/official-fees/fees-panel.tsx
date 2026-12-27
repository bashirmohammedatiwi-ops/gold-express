"use client";

import { type OfficialFee, officialFeeRate } from "@dahab/shared";
import { useState } from "react";
import { Badge, Button, Panel, PanelTitle, Row, Rows } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { EndFeeDialog, NewFeeDialog } from "./fee-dialogs";

const daysOf = ({ startsOn, endsOn }: OfficialFee) =>
  endsOn === null
    ? `من ${formatDate(startsOn)}`
    : `من ${formatDate(startsOn)} إلى ${formatDate(endsOn)}`;

export function FeesPanel({ fees, canWrite }: { fees: OfficialFee[]; canWrite: boolean }) {
  const [isAdding, setAdding] = useState(false);
  const [open, setOpen] = useState<OfficialFee>();
  return (
    <Panel>
      <PanelTitle
        aside={
          canWrite && (
            <Button variant="gold" onClick={() => setAdding(true)}>
              أضف رسماً
            </Button>
          )
        }
      >
        الرسوم
      </PanelTitle>
      <Rows>
        {fees.map((fee) => (
          <Row
            key={fee.id}
            title={`${fee.name}: ${officialFeeRate(fee)}`}
            detail={daysOf(fee)}
            aside={
              <>
                {fee.endsOn !== null && <Badge>له آخر يوم</Badge>}
                {canWrite && (
                  <Button
                    variant="quiet"
                    aria-label={`تغيير ${fee.name}`}
                    onClick={() => setOpen(fee)}
                  >
                    تغيير
                  </Button>
                )}
              </>
            }
          />
        ))}
      </Rows>
      {fees.length === 0 && (
        <p className="px-5 pb-5 text-muted">
          لم يُكتب رسم بعد. اكتب ما تدفعه الشركة عن شحناتها، ويُحسب على كل شهر وحده.
        </p>
      )}
      {isAdding && <NewFeeDialog onClose={() => setAdding(false)} />}
      {open && <EndFeeDialog fee={open} onClose={() => setOpen(undefined)} />}
    </Panel>
  );
}
