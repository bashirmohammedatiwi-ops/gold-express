"use client";

import { type BoxMove, can, ENTRY_KINDS } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { Badge, Button, ListState, LoadMore, Panel, PanelTitle, Table } from "@/components/ui";
import { DownloadButton } from "@/features/downloads/download-button";
import { formatMoment, formatNumber } from "@/lib/format";
import { boxMovesQuery } from "@/lib/money-queries";
import { useMoneyReader } from "@/lib/money-reader";

/** ما دخل صناديق الفرع وما خرج. المدير يؤشر على ما لا يفهمه، فينتظر توضيح المحاسب */
export function BoxMoves({ branchId }: { branchId: number }) {
  const reader = useMoneyReader();
  const { me } = reader;
  const query = useInfiniteQuery(boxMovesQuery({ branchId }, reader));
  const [flagging, setFlagging] = useState<BoxMove>();
  const moves = query.isSuccess ? query.data.pages.flatMap((page) => page.items) : [];
  const mayFlag = can(me, "cash.approve");
  return (
    <Panel>
      <PanelTitle
        aside={
          query.isSuccess && (
            <DownloadButton name="box-moves" filters={{ branchId }} label="نزّل الحركات" />
          )
        }
      >
        حركات الصناديق
      </PanelTitle>
      {moves.length > 0 && (
        <Table head={["الحركة", "الصندوق", "المبلغ (د.ع)", "متى", ""]}>
          {moves.map((move) => (
            <tr key={move.entryId}>
              <td>
                <span className="font-semibold">{ENTRY_KINDS[move.kind]}</span>
                {move.note && <span className="block text-xs text-muted">{move.note}</span>}
              </td>
              <td>
                {move.boxOwnerName}
                {move.actorName !== move.boxOwnerName && (
                  <span className="block text-xs text-muted">نفذها {move.actorName}</span>
                )}
              </td>
              <td className="font-semibold tabular-nums">
                <bdi dir="ltr">{formatNumber(move.amount)}</bdi>
              </td>
              <td className="whitespace-nowrap">{formatMoment(move.at)}</td>
              <td>
                {move.flagId !== null ? (
                  <Badge tone="warn">مؤشر عليها</Badge>
                ) : (
                  mayFlag &&
                  move.amount > 0 && (
                    <Button variant="quiet" onClick={() => setFlagging(move)}>
                      أشّر عليها
                    </Button>
                  )
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}
      <ListState query={query} empty={moves.length === 0} emptyText="لا حركات بعد." />
      {query.isSuccess && <LoadMore query={query} />}
      {mayFlag &&
        flagging &&
        moves.some((m) => m.entryId === flagging.entryId && m.flagId === null && m.amount > 0) && (
          <NoteDialog
            expectedUserId={me.id}
            path="/box-flags"
            body={{ entryId: flagging.entryId }}
            field="reason"
            title={`تأشير على ${formatNumber(flagging.amount)}`}
            description="يبقى مالها في الفرع حتى تُوضَّح، ويُورَّد الباقي"
            label="ما الذي لا يتضح فيها؟"
            action="أشّر عليها"
            onClose={() => setFlagging(undefined)}
          />
        )}
    </Panel>
  );
}
