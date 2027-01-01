"use client";

import type { ScanSession } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { Button, Dialog, ListState, Row, Rows } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { scanSessionQuery } from "@/lib/work-queries";
import { WaitingRows } from "./waiting-dialog";

/**
 * نهاية استلام رحلة وفيها ما لم يُمسح: ما هو، وما يوضع جانباً.
 * الأول «أكملها لاحقاً»: الباقي في أغلب المرات ما زال ينزل من السيارة، والرحلة تبقى في عمل المخزن حتى تُغلق.
 * أما إغلاقها فيفتح قضايا فقدان على السائق، فلا يكون أقرب زر. وكذلك ترتيب الزرين في صفحة الرحلة.
 */
export function ArrivalEndDialog({
  session: { id, subject },
  tripId,
  missing,
  isLeaving,
  onLeave,
  onClose,
}: {
  session: ScanSession;
  tripId: number;
  missing: number;
  isLeaving: boolean;
  /** ينهي المسح ويرجع */
  onLeave: () => void;
  onClose: () => void;
}) {
  const query = useQuery({ ...scanSessionQuery(id), staleTime: 0 });
  const aside = query.data?.aside ?? [];
  const [reporting, setReporting] = useState(false);
  const count = formatNumber(missing);
  if (reporting) {
    return (
      <NoteDialog
        path={`/trips/${tripId}/close`}
        title={`لم تصل ${count}`}
        description="تبقى على ذمة السائق، وتُفتح لكل واحدة قضية فقدان"
        label="ما تعرفه عنها"
        action={`أبلّغ عن ${count} وأغلق الرحلة`}
        onDone={onLeave}
        onClose={() => setReporting(false)}
      />
    );
  }
  return (
    <Dialog
      title={`بقيت ${count} لم تُمسح`}
      {...(subject && { description: `من ${subject}` })}
      onClose={onClose}
    >
      <WaitingRows sessionId={id} />
      {aside.length > 0 && (
        <section className="pt-3">
          <h3 className="font-semibold">ضعها جانباً</h3>
          <div className="-mx-5">
            <Rows>
              {aside.map(({ code, message }) => (
                <Row key={code} title={<bdi dir="ltr">{code}</bdi>} detail={message} />
              ))}
            </Rows>
          </div>
        </section>
      )}
      {query.error && <ListState query={query} empty={false} emptyText="" />}
      <div className="sticky -bottom-6 -mx-6 -mb-6 grid gap-2.5 bg-panel px-6 pt-3 pb-6 sm:grid-cols-2">
        <p className="text-muted sm:col-span-2">
          إذا بقي شيء في السيارة فأكملها لاحقاً. تبقى الرحلة مفتوحة في عملك.
        </p>
        <Button size="main" busy={isLeaving} onClick={onLeave}>
          أكملها لاحقاً
        </Button>
        <Button
          size="main"
          variant="secondary"
          disabled={isLeaving}
          onClick={() => setReporting(true)}
        >
          أغلقها وأبلّغ عن {count}
        </Button>
      </div>
    </Dialog>
  );
}
