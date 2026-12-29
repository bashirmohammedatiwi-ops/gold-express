"use client";

import {
  CALL_PARTIES,
  CALL_RESULTS,
  CALLS,
  FOLLOW_UPS,
  type FollowUpTask,
  type NextFollowUp,
} from "@dahab/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Phone } from "lucide-react";
import { useState } from "react";
import { Beside } from "@/components/beside";
import { Page } from "@/components/page";
import { Button, ButtonLink, FormError, ListState, Panel, WorkPanel } from "@/components/ui";
import { ShipmentAmountsPanel } from "@/features/amounts/shipment-amounts";
import { SilentCarriers } from "@/features/carriers/silent-carriers";
import { DeliveryProofPanel } from "@/features/delivery-proof/delivery-proof-panel";
import { OperationDialog } from "@/features/shipments/operation-dialog";
import { api } from "@/lib/api";
import { formatMoment, formatNumber } from "@/lib/format";
import { myFollowUpQuery } from "@/lib/work-queries";
import { type CallInput, CallResults } from "./call-results";
import { whatHappened, whyCall } from "./follow-up-text";
import { TaskDetails } from "./task-details";

/** مهمة واحدة أمام الموظف. النتيجة تُحفظ وتُفتح التي بعدها */
export function TaskWork() {
  const client = useQueryClient();
  const query = useQuery(myFollowUpQuery);
  const [saved, setSaved] = useState<string>();
  const show = (next: NextFollowUp) => client.setQueryData(myFollowUpQuery.queryKey, next);
  const takeNext = () => api<NextFollowUp>("/follow-ups/next", { method: "POST" });
  const next = useMutation({ mutationFn: takeNext, onSuccess: show });
  const record = useMutation({
    mutationFn: async ({ number, ...body }: CallInput & { number: string }) => {
      await api(`/shipments/${number}/calls`, { method: "POST", body });
      return takeNext();
    },
    onSuccess: (following, { result }) => {
      setSaved(CALL_RESULTS[result].label);
      show(following);
    },
  });
  const release = useMutation({
    mutationFn: () => api("/follow-ups/release", { method: "POST" }),
    onSuccess: () => query.refetch(),
  });
  const { data } = query;
  const task = data?.task;
  return (
    <Page
      narrow={!task}
      title={task ? FOLLOW_UPS[task.kind] : "المهمة الآن"}
      description={data && `أنجزت ${formatNumber(data.doneToday)} اليوم`}
    >
      {!data && (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
      {task && (
        <Task
          // نتيجة جديدة تعني اتصالاً جديداً من أوله
          key={`${task.id} ${task.calls.length}`}
          task={task}
          busy={record.isPending || release.isPending}
          error={record.error ?? release.error}
          onCall={(call) => record.mutate({ ...call, number: task.number })}
          onRelease={() => release.mutate()}
          onConfirmed={() => next.mutate()}
        />
      )}
      {task?.kind === "courier_waiting" && <DeliveryProofPanel number={task.number} />}
      {(task?.kind === "courier_waiting" || task?.kind === "carrier_partial") && (
        <ShipmentAmountsPanel number={task.number} withAsk />
      )}
      {data && !task && (
        <NoTask
          state={data}
          busy={next.isPending}
          error={next.error}
          onTake={() => next.mutate()}
        />
      )}
      <p role="status" className="text-sm text-muted">
        {saved && `حُفظ: ${saved}. ${task ? "هذه المهمة التالية." : ""}`}
      </p>
      <SilentCarriers />
    </Page>
  );
}

function Task({
  task,
  busy,
  error,
  onCall,
  onRelease,
  onConfirmed,
}: {
  task: FollowUpTask;
  busy: boolean;
  error: Error | null;
  onCall: (call: CallInput) => void;
  onRelease: () => void;
  onConfirmed: () => void;
}) {
  const [called, setCalled] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const { party, unanswered } = task;
  const name = party === "customer" ? task.recipientName : task.merchantName;
  const why = whyCall(task);
  return (
    <Beside label="الشحنة والاتصالات السابقة" details={<TaskDetails task={task} />}>
      {(folded) => (
        <WorkPanel>
          <p className="text-lg leading-relaxed">
            {whatHappened(task)}
            {why && <b className="block">{why}</b>}
          </p>
          <div>
            <p className="text-xl font-bold">{name ?? CALL_PARTIES[party]}</p>
            <p className="text-muted">
              {CALL_PARTIES[party]}
              {party === "customer" &&
                unanswered < CALLS &&
                `، الاتصال ${formatNumber(unanswered + 1)} من ${formatNumber(CALLS)}`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {task.phones.map((phone, index) => (
              <ButtonLink
                key={phone}
                href={`tel:${phone}`}
                size="main"
                variant={called || index < task.phones.length - 1 ? "secondary" : "gold"}
                className="flex-1"
                onClick={() => setCalled(true)}
              >
                <Phone aria-hidden className="size-5" />
                اتصل
                <bdi dir="ltr" className="tabular-nums">
                  {phone}
                </bdi>
              </ButtonLink>
            ))}
          </div>
          {called && <CallResults task={task} busy={busy} onSave={onCall} />}
          <FormError error={error} />
          {folded}
          <div className="flex flex-wrap items-center gap-2.5 border-t border-line pt-4">
            {task.canConfirmReturn && (
              <Button variant="secondary" disabled={busy} onClick={() => setConfirming(true)}>
                انتهت زياراتها، أكّد راجعها
              </Button>
            )}
            <Button variant="quiet" disabled={busy} onClick={onRelease}>
              أعدها إلى القائمة
            </Button>
            <span className="text-sm text-muted">محجوزة لك حتى {formatMoment(task.heldUntil)}</span>
          </div>
          {confirming && (
            <OperationDialog
              number={task.number}
              operation="confirm_return"
              onDone={onConfirmed}
              onClose={() => setConfirming(false)}
            />
          )}
        </WorkPanel>
      )}
    </Beside>
  );
}

function NoTask({
  state: { waiting, later, nextAt },
  busy,
  error,
  onTake,
}: {
  state: NextFollowUp;
  busy: boolean;
  error: Error | null;
  onTake: () => void;
}) {
  return (
    <WorkPanel
      actions={
        waiting > 0 && (
          <Button variant="gold" size="main" busy={busy} onClick={onTake}>
            خذ المهمة التالية
          </Button>
        )
      }
    >
      <p>
        <span className="figure block text-5xl leading-tight">{formatNumber(waiting)}</span>
        <span className="text-lg font-semibold">
          {waiting > 0 ? "تنتظر الآن، والأهم أولاً" : "لا مهمة تنتظر الآن"}
        </span>
      </p>
      {later > 0 && nextAt && (
        <p className="text-muted">
          {formatNumber(later)} لم يحن وقتها، وأقربها {formatMoment(nextAt)}.
        </p>
      )}
      <FormError error={error} />
    </WorkPanel>
  );
}
