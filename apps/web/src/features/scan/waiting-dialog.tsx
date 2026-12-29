"use client";

import { useQuery } from "@tanstack/react-query";
import { Dialog, ListState, Row, Rows } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import { waitingQuery } from "@/lib/work-queries";

/** ما لم يُمسح بعد، ليُبحث عنه بالاسم والمنطقة */
export function WaitingRows({ sessionId }: { sessionId: number }) {
  const query = useQuery({ ...waitingQuery(sessionId), staleTime: 0 });
  return (
    <>
      <div className="-mx-5">
        <Rows>
          {query.data?.map((item) => (
            <Row
              key={item.number}
              title={<bdi dir="ltr">{item.number}</bdi>}
              detail={[item.areaName ?? "بلا منطقة", item.recipientName, item.merchantName]
                .filter(Boolean)
                .join("، ")}
              aside={<span className="tabular-nums">{formatMoney(item.codAmount)}</span>}
            />
          ))}
        </Rows>
      </div>
      <ListState query={query} empty={query.data?.length === 0} emptyText="مُسحت كلها." />
    </>
  );
}

export const WaitingDialog = ({
  sessionId,
  onClose,
}: {
  sessionId: number;
  onClose: () => void;
}) => (
  <Dialog title="لم تُمسح بعد" onClose={onClose}>
    <WaitingRows sessionId={sessionId} />
  </Dialog>
);
