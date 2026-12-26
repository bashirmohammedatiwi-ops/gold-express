"use client";

import { type CourierDay, OPERATIONS, type UnplacedResult } from "@dahab/shared";
import Link from "next/link";
import { useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { Button, Panel, PanelTitle, Row, Rows, textLink } from "@/components/ui";
import { formatMoment, formatMoney } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { worksAt } from "@/lib/work";

/** سجلها المندوب بلا إنترنت، ثم وصلت وحال الشحنة لا تقبلها. لا يُقفل يومه قبل أن تُحسم */
export function UnplacedResults({ day }: { day: CourierDay }) {
  const me = useMe();
  const [settling, setSettling] = useState<UnplacedResult>();
  if (day.unplaced.length === 0) return null;
  const maySettle = day.courierId !== me.id && worksAt(me, day.branchId, "couriers.supervise");
  return (
    <Panel waiting>
      <PanelTitle>وصلت من هاتفه ولم تُقبل</PanelTitle>
      <Rows>
        {day.unplaced.map((result) => (
          <Row
            key={result.id}
            title={
              <Link href={`/shipments/${result.number}`} className={textLink}>
                <bdi dir="ltr">{result.number}</bdi>
              </Link>
            }
            detail={detailOf(result)}
            aside={
              maySettle && (
                <Button variant="secondary" onClick={() => setSettling(result)}>
                  عرفت ما حدث
                </Button>
              )
            }
          />
        ))}
      </Rows>
      {settling && (
        <NoteDialog
          path={`/couriers/${day.courierId}/day/unplaced/${settling.id}/settle`}
          title={`ما حدث للشحنة ${settling.number}`}
          label="ما تأكدت منه، وكيف صُححت الشحنة"
          action="احسمها"
          onClose={() => setSettling(undefined)}
        />
      )}
    </Panel>
  );
}

const detailOf = ({ result, collected, happenedAt, message }: UnplacedResult): string =>
  [
    `سجل «${OPERATIONS[result].label}» ${formatMoment(happenedAt)}`,
    collected !== null && `قبض ${formatMoney(collected)}`,
    message,
  ]
    .filter(Boolean)
    .join("، ");
