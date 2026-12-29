"use client";

import { inOrderWords, type OwnShipment } from "@dahab/shared";
import { useState } from "react";
import { Button, Dialog, FormError, Notice, Panel, PanelTitle, Row, Rows } from "@/components/ui";
import { useSave } from "@/lib/queries";
import { send } from "../api";
import { useCan } from "../queries";
import { ChangeDialog } from "./change-dialog";
import {
  CHANGE_NAMES,
  type Changeable,
  changeableIn,
  changeIn,
  mayAskFor,
  nowIn,
  optionFor,
  otherValue,
} from "./changes";

/** الطلب عندنا، فلا يعدّله بنفسه: يطلب تغييراً واحداً، ويرى أين وصل */
export function ChangesPanel({ order }: { order: OwnShipment }) {
  const [asking, setAsking] = useState<Changeable>();
  const [isStopping, setStopping] = useState(false);
  const stop = optionFor(order, "cancel");
  const rows = changeableIn(order);
  const canChange = rows.length > 0 || !!stop;
  if (!canChange && order.changes.length === 0) return null;
  return (
    <Panel id="changes">
      <PanelTitle>{canChange ? "غيّر شيئاً في الطلب" : "ما طلبت تغييره"}</PanelTitle>
      <div className="grid gap-2.5 px-5 empty:hidden last:pb-5">
        {order.changes.map((change) => (
          <ChangeNote key={change.id} order={order} change={change} />
        ))}
      </div>
      {rows.length > 0 && (
        <Rows>
          {rows.map((kind) => {
            const may = mayAskFor(order, kind);
            const why = order.options.find((option) => option.kind === kind)?.why;
            return (
              <Row
                key={kind}
                title={CHANGE_NAMES[kind]}
                detail={
                  may || changeIn(order, kind) ? (
                    <Now order={order} kind={kind} />
                  ) : (
                    why && inOrderWords(why)
                  )
                }
                aside={
                  may && (
                    <Button variant="quiet" onClick={() => setAsking(kind)}>
                      غيّره
                      <span className="sr-only">: {CHANGE_NAMES[kind]}</span>
                    </Button>
                  )
                }
              />
            );
          })}
        </Rows>
      )}
      {stop && (
        <div className="px-5 pb-4">
          <Button variant="danger" onClick={() => setStopping(true)}>
            أوقف الطلب وأرجعه إليّ
          </Button>
        </div>
      )}
      {asking && <ChangeDialog order={order} kind={asking} onClose={() => setAsking(undefined)} />}
      {isStopping && (
        <StopDialog order={order} why={stop?.why ?? null} onClose={() => setStopping(false)} />
      )}
    </Panel>
  );
}

/** الهاتف يُتصل به من هنا، فهو لا يُكرر في بيانات الطلب تحتها */
function Now({ order, kind }: { order: OwnShipment; kind: Changeable }) {
  const now = nowIn(order, kind);
  if (kind !== "phone") return now;
  return (
    <a href={`tel:${now}`} className="text-link">
      <bdi>{now}</bdi>
    </a>
  );
}

function StopDialog({
  order,
  why,
  onClose,
}: {
  order: OwnShipment;
  why: string | null;
  onClose: () => void;
}) {
  const [requestId] = useState(() => crypto.randomUUID());
  const save = useSave(() =>
    send(`/shipments/${order.number}/changes`, {
      ...{ requestId, kind: "cancel", value: null, reason: null },
    }),
  );
  return (
    <Dialog
      title="نوقفه ونرجعه إليك؟"
      description={why ? inOrderWords(why) : "يرجع إليك مع الرواجع."}
      onClose={onClose}
    >
      <div className="grid gap-4">
        <FormError error={save.error} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            لا
          </Button>
          <Button
            variant="danger"
            busy={save.isPending}
            onClick={() => save.mutate(undefined, { onSuccess: onClose })}
          >
            نعم، أوقفه
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** أين وصل ما طلبه، ومعه التراجع ما دام ممكناً */
function ChangeNote({
  order,
  change,
}: {
  order: OwnShipment;
  change: OwnShipment["changes"][number];
}) {
  const asks = useCan("changes.request");
  const save = useSave(() => send(`/shipments/${order.number}/changes/${change.id}/withdraw`));
  const name = change.kind === "cancel" ? "إيقاف الطلب" : CHANGE_NAMES[change.kind];
  const other = otherValue(order, change);
  return (
    <>
      <Notice tone={change.tone === "waiting" ? "warn" : "bad"}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p>
            <b>{name}:</b> {inOrderWords(change.text)}
            {other && <span className="block text-ink">{other}</span>}
          </p>
          {change.mayWithdraw && asks && (
            <Button variant="quiet" busy={save.isPending} onClick={() => save.mutate(undefined)}>
              ألغِ التغيير
            </Button>
          )}
        </div>
      </Notice>
      <FormError error={save.error} />
    </>
  );
}
