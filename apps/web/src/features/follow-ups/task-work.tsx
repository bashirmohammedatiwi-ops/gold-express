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
import { api, isOffline, RequestError } from "@/lib/api";
import { formatMoment, formatNumber } from "@/lib/format";
import { myFollowUpQuery } from "@/lib/work-queries";
import { type CallInput, CallResults } from "./call-results";
import { whatHappened, whyCall } from "./follow-up-text";
import { TaskDetails } from "./task-details";

/** مهمة واحدة أمام الموظف. النتيجة تُحفظ وتُفتح التي بعدها */
export function TaskWork() {
  const client = useQueryClient();
  const [unconfirmed, setUnconfirmed] = useState<CallInput & { number: string }>();
  const [saved, setSaved] = useState<string>();
  const next = useMutation({
    retry: false,
    mutationFn: async (mode: "take" | "recover" | "released") => {
      await client.cancelQueries({ queryKey: myFollowUpQuery.queryKey, exact: true });
      if (mode !== "take") {
        // قد يكون الحجز قد نجح وضاع الرد فقط.
        const held = await api<NextFollowUp>("/follow-ups/mine");
        if (mode === "released" || held.task || !held.waiting) return held;
      }
      return api<NextFollowUp>("/follow-ups/next", { method: "POST" });
    },
    onSuccess: (following) => {
      client.setQueryData(myFollowUpQuery.queryKey, following);
    },
  });
  const released = next.variables === "released";
  const advancing = next.isPending || next.isError;
  const query = useQuery({
    ...myFollowUpQuery,
    enabled: !advancing && !unconfirmed,
    refetchOnMount: "always",
  });
  const advance = (message?: string, afterRelease = false) => {
    setSaved(message);
    // فور تأكيد الحفظ لا نعرض نموذج الاتصال القديم مرة أخرى.
    client.setQueryData(
      myFollowUpQuery.queryKey,
      (current) => current && { ...current, task: null },
    );
    next.mutate(afterRelease ? "released" : "take");
  };
  const record = useMutation({
    retry: false,
    mutationFn: ({ number, ...body }: CallInput & { number: string }) =>
      api(`/shipments/${number}/calls`, { method: "POST", body }),
    onMutate: () => setSaved(undefined),
    onError: (error, attempt) => {
      const ambiguous =
        isOffline(error) ||
        (error instanceof RequestError && (error.status >= 500 || error.status === 408));
      setUnconfirmed(ambiguous ? attempt : undefined);
    },
    onSuccess: (_, { result }) => {
      setUnconfirmed(undefined);
      advance(CALL_RESULTS[result].label);
    },
  });
  const release = useMutation({
    mutationFn: () => api("/follow-ups/release", { method: "POST" }),
    onSuccess: () => {
      record.reset();
      advance(undefined, true);
    },
  });
  const { data } = query;
  const task = advancing || unconfirmed ? null : data?.task;
  return (
    <Page
      narrow={!task}
      title={task ? FOLLOW_UPS[task.kind] : "المهمة الآن"}
      description={
        !advancing && !unconfirmed && data
          ? `أنجزت ${formatNumber(data.doneToday)} اليوم`
          : undefined
      }
    >
      {saved && (
        <p
          role="status"
          className="rounded-control bg-brand-tint px-4 py-3 font-bold text-link"
        >{`حُفظ: ${saved}.`}</p>
      )}
      {unconfirmed && (
        <WorkPanel>
          <p className="text-lg font-bold">لم يصل تأكيد حفظ المكالمة</p>
          <p>
            الشحنة <bdi>{unconfirmed.number}</bdi> · {CALL_RESULTS[unconfirmed.result].label}
          </p>
          <p>سنعيد إرسال النتيجة نفسها. إذا سبق حفظها، لن تتكرر المكالمة في السجل.</p>
          <Button
            size="main"
            variant="gold"
            busy={record.isPending}
            onClick={() => record.mutate(unconfirmed)}
          >
            تحقّق من حفظ المكالمة
          </Button>
        </WorkPanel>
      )}
      {advancing && (
        <WorkPanel>
          {next.isError ? (
            <>
              <p className="text-lg font-bold">
                {released ? "أُعيدت المهمة إلى القائمة وتعذّر تحديثها" : "تعذّر جلب المهمة التالية"}
              </p>
              {saved && <p>سُجّلت المكالمة. لا تحتاج إلى تسجيلها مرة أخرى.</p>}
              <FormError error={next.error} />
              <Button
                variant="gold"
                size="main"
                onClick={() => next.mutate(released ? "released" : "recover")}
              >
                {released ? "أعد تحديث القائمة" : "أعد جلب المهمة"}
              </Button>
            </>
          ) : (
            <p aria-live="polite">{released ? "جارٍ تحديث القائمة…" : "جارٍ جلب المهمة التالية…"}</p>
          )}
        </WorkPanel>
      )}
      {!advancing && !unconfirmed && !data && (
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
          error={(record.variables?.number === task.number ? record.error : null) ?? release.error}
          onCall={(call) => record.mutate({ ...call, number: task.number })}
          onRelease={() => release.mutate()}
          onConfirmed={() => advance()}
        />
      )}
      {task?.kind === "courier_waiting" && <DeliveryProofPanel number={task.number} />}
      {(task?.kind === "courier_waiting" || task?.kind === "carrier_partial") && (
        <ShipmentAmountsPanel number={task.number} withAsk />
      )}
      {!advancing && !unconfirmed && data && !task && (
        <NoTask state={data} onTake={() => advance()} />
      )}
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
  onTake,
}: {
  state: NextFollowUp;
  onTake: () => void;
}) {
  return (
    <WorkPanel
      actions={
        waiting > 0 && (
          <Button variant="gold" size="main" onClick={onTake}>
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
    </WorkPanel>
  );
}
