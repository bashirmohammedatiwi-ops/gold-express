"use client";

import {
  can,
  OPENING_MOVE_KINDS,
  OPENING_MOVE_STATUS_LABELS,
  type OpeningMove,
  type OpeningMoveStatus,
  WAS_PAID,
} from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { PaperDialog } from "@/components/paper-dialog";
import { PhotoDialog } from "@/components/photo-strip";
import {
  Badge,
  Button,
  FormError,
  ListState,
  LoadMore,
  Panel,
  PanelTitle,
  Row,
  Rows,
  type Tone,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formatMoment, formatNumber } from "@/lib/format";
import { movesQuery } from "@/lib/opening-queries";
import { useMe, useSave } from "@/lib/queries";
import { CorrectionDialog } from "./correction-dialog";
import { FoundParcelDialog } from "./found-parcel-dialog";
import { OfficeCashDialog } from "./office-cash-dialog";

const TONES: Record<OpeningMoveStatus, Tone> = {
  waiting: "warn",
  done: "good",
  refused: "neutral",
};
type New = "correction" | "shipment" | "office";
interface Asked {
  is: "refuse" | "paper" | "photo";
  move: OpeningMove;
}

/** كل ما يتغير بعد النقل: يحضّره المحاسب، ويوافق عليه غيره، وصاحب الحق إذا نقص */
export function MovesPanel({ branchId, isMoved }: { branchId: number | null; isMoved: boolean }) {
  const me = useMe();
  const [adding, setAdding] = useState<New>();
  const [asked, setAsked] = useState<Asked>();
  const query = useInfiniteQuery(movesQuery(branchId === null ? {} : { branchId }));
  const approve = useSave((id: number) => api(`/opening-moves/${id}/approve`, { method: "POST" }));
  const moves = query.data?.pages.flatMap((page) => page.items) ?? [];
  const mayPrepare = can(me, "openings.prepare");
  const close = () => setAdding(undefined);
  return (
    <Panel>
      <PanelTitle
        aside={
          mayPrepare && (
            <span className="flex flex-wrap gap-2">
              {isMoved && (
                <>
                  <Button onClick={() => setAdding("correction")}>صحّح رصيد تاجر</Button>
                  <Button variant="secondary" onClick={() => setAdding("shipment")}>
                    شحنة ليست في الملف
                  </Button>
                </>
              )}
              {me.scope === "company" && (
                <Button variant="secondary" onClick={() => setAdding("office")}>
                  نقد الإدارة
                </Button>
              )}
            </span>
          )
        }
      >
        التصحيحات والإضافات
      </PanelTitle>
      <FormError error={approve.error} />
      <Rows>
        {moves.map((move) => (
          <Row
            key={move.id}
            title={titleOf(move)}
            detail={<Story move={move} />}
            // أربعة أزرار بجانب النص على الهاتف تضيّقه إلى كلمة في السطر
            asideBelow
            aside={
              <span className="flex flex-wrap items-center gap-2 sm:justify-end">
                {move.amount !== null && (
                  <b dir="ltr" className="tabular-nums">
                    {move.amount > 0 && "+"}
                    {formatNumber(move.amount)}
                  </b>
                )}
                {move.paperPhoto && (
                  <Button variant="quiet" onClick={() => setAsked({ is: "photo", move })}>
                    صورة الورقة
                  </Button>
                )}
                {move.maySign && (
                  <Button variant="secondary" onClick={() => setAsked({ is: "paper", move })}>
                    وقّع على ورقة
                  </Button>
                )}
                {move.mayApprove && (
                  <Button
                    busy={approve.isPending && approve.variables === move.id}
                    onClick={() => approve.mutate(move.id)}
                  >
                    أوافق
                  </Button>
                )}
                {move.mayRefuse && (
                  <Button variant="secondary" onClick={() => setAsked({ is: "refuse", move })}>
                    ارفضه
                  </Button>
                )}
                <Badge tone={TONES[move.status]}>{OPENING_MOVE_STATUS_LABELS[move.status]}</Badge>
              </span>
            }
          />
        ))}
      </Rows>
      <ListState query={query} empty={moves.length === 0} emptyText="لم يُصحح شيء بعد النقل." />
      <LoadMore query={query} />
      {adding === "correction" && <CorrectionDialog onClose={close} />}
      {adding === "shipment" && branchId !== null && (
        <FoundParcelDialog branchId={branchId} onClose={close} />
      )}
      {adding === "office" && <OfficeCashDialog onClose={close} />}
      {asked && <AskedDialog {...asked} onClose={() => setAsked(undefined)} />}
    </Panel>
  );
}

function AskedDialog({ is, move, onClose }: Asked & { onClose: () => void }) {
  const about = titleOf(move);
  if (is === "refuse") {
    return (
      <NoteDialog
        path={`/opening-moves/${move.id}/refuse`}
        field="reason"
        title="رفض الطلب"
        description={about}
        label="السبب"
        action="ارفضه"
        onClose={onClose}
      />
    );
  }
  if (is === "photo" && move.paperPhoto) {
    return (
      <PhotoDialog
        title={`الورقة ${move.paper}`}
        description={about}
        photo={move.paperPhoto}
        onClose={onClose}
      />
    );
  }
  return (
    <PaperDialog
      path={`/opening-moves/${move.id}`}
      title={`${move.merchantName} وافق على ورقة`}
      description={about}
      onClose={onClose}
    />
  );
}

const titleOf = ({ kind, merchantName, branchName, oldNumber }: OpeningMove): string =>
  [OPENING_MOVE_KINDS[kind], oldNumber, merchantName ?? branchName ?? "الإدارة العامة"]
    .filter(Boolean)
    .join("، ");

/** السبب، ثم من وافق ومن بقي */
function Story({ move }: { move: OpeningMove }) {
  const { reason, paper, at, preparedByName, branchByName, officeByName, merchantByName } = move;
  const { shipment, cashPlace } = move;
  const signed = [branchByName, officeByName].filter(Boolean).join("، ");
  return (
    <>
      <span className="block wrap-anywhere">
        {reason}
        {paper && !merchantByName && ` (الورقة ${paper})`}
        {cashPlace && `. في ${cashPlace}`}
      </span>
      {shipment && (
        <span className="block">
          مبلغها {formatNumber(shipment.cash)}، وأجرتها {formatNumber(shipment.fee)}،{" "}
          {WAS_PAID[shipment.wasPaid]}
        </span>
      )}
      <span className="block">
        حضّره {preparedByName}، {formatMoment(at)}
        {signed && `. وافق ${signed}`}
        {merchantByName && `. وافق التاجر: ${merchantByName}`}
        {move.needsMerchant &&
          move.status === "waiting" &&
          ". ينتظر جواب التاجر من تطبيقه، أو ورقة يوقّعها"}
        {move.refusedByName && `. رفضه ${move.refusedByName}: ${move.refuseReason}`}
      </span>
    </>
  );
}
