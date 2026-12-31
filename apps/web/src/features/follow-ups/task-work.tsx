"use client";

import { CALL_RESULTS, can, FOLLOW_UPS, type NextFollowUp, onlyReads } from "@dahab/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Page } from "@/components/page";
import { Button, FormError, ListState, Panel, WorkPanel } from "@/components/ui";
import { ShipmentAmountsPanel } from "@/features/amounts/shipment-amounts";
import { SilentCarriers } from "@/features/carriers/silent-carriers";
import { DeliveryProofPanel } from "@/features/delivery-proof/delivery-proof-panel";
import { api, isOffline, RequestError } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { myFollowUpQuery } from "@/lib/work-queries";
import type { CallInput } from "./call-results";
import { NoTask, TaskCard } from "./task-card";

/** مهمة واحدة أمام الموظف. النتيجة تُحفظ وتُفتح التي بعدها */
export function TaskWork() {
  const me = useMe();
  const scope = useTicketScope();
  if (!scope || !can(me, "shipments.follow_up") || onlyReads(me))
    return (
      <Page title="المهمة الآن" narrow>
        <Panel>
          <p className="p-5">تعذّر التحقق من صلاحية متابعة الشحنات.</p>
        </Panel>
      </Page>
    );
  return (
    <Queue key={scope} scope={scope} expectedUserId={me.id} reads={can(me, "shipments.read")} />
  );
}

type Attempt = CallInput & { number: string; expectedTaskId: number; expectedHeldUntil: string };

function Queue({
  scope,
  expectedUserId,
  reads,
}: {
  scope: string;
  expectedUserId: string;
  reads: boolean;
}) {
  const client = useQueryClient();
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const mine = myFollowUpQuery(scope, expectedUserId);
  const [expired, setExpired] = useState<string>();
  const [unconfirmed, setUnconfirmed] = useState<Attempt>();
  const [saved, setSaved] = useState<string>();
  const next = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: async (mode: "take" | "recover" | "released") => {
      await client.cancelQueries({ queryKey: mine.queryKey, exact: true });
      if (mode !== "take") {
        // قد يكون الحجز قد نجح وضاع الرد فقط.
        const held = await api<NextFollowUp>("/follow-ups/mine", { expectedUserId });
        if (mode === "released" || held.task || !held.waiting) return held;
      }
      if (!mounted.current) throw new Error("غادرت المهمة");
      return api<NextFollowUp>("/follow-ups/next", { method: "POST", body: { expectedUserId } });
    },
    onSuccess: (following) => {
      if (mounted.current) client.setQueryData(mine.queryKey, following);
    },
  });
  const released = next.variables === "released";
  const advancing = next.isPending || next.isError;
  const advance = (message?: string, afterRelease = false) => {
    if (!mounted.current) return;
    setSaved(message);
    // فور تأكيد الحفظ لا نعرض نموذج الاتصال القديم مرة أخرى.
    client.setQueryData(mine.queryKey, (current) => current && { ...current, task: null });
    next.mutate(afterRelease ? "released" : "take");
  };
  const record = useMutation({
    retry: false,
    mutationFn: ({ number, ...body }: Attempt) =>
      api(`/shipments/${number}/calls`, { method: "POST", body: { ...body, expectedUserId } }),
    onMutate: async () => {
      setSaved(undefined);
      await client.cancelQueries({ queryKey: mine.queryKey, exact: true });
    },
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
    retry: false,
    mutationFn: async ({
      expectedTaskId,
      expectedHeldUntil,
    }: {
      expectedTaskId: number;
      expectedHeldUntil: string;
    }) => {
      await client.cancelQueries({ queryKey: mine.queryKey, exact: true });
      return api<{ ok: true; state?: NextFollowUp }>("/follow-ups/release", {
        method: "POST",
        body: { expectedUserId, expectedTaskId, expectedHeldUntil, includeState: true },
      });
    },
    onSuccess: async ({ state }) => {
      if (!mounted.current) return;
      await client.cancelQueries({ queryKey: mine.queryKey, exact: true });
      record.reset();
      setSaved(undefined);
      if (state) client.setQueryData(mine.queryKey, state);
      else advance(undefined, true);
    },
  });
  const busy = record.isPending || release.isPending;
  const query = useQuery({
    ...mine,
    enabled: !busy && !advancing && !unconfirmed,
    refetchOnMount: "always",
  });
  const denied =
    release.isError ||
    (record.error instanceof RequestError && [401, 403, 404, 409].includes(record.error.status));
  const data = query.isSuccess && query.isFetchedAfterMount ? query.data : undefined;
  const held = advancing || unconfirmed || denied ? null : data?.task;
  const until = held?.heldUntil;
  const { refetch } = query;
  useEffect(() => {
    if (!until || expired === until) return;
    function check() {
      if (until && Date.parse(until) <= Date.now()) {
        setExpired(until);
        if (!busy) void refetch();
      }
    }
    const timer = window.setTimeout(check, Math.max(0, Date.parse(until) - Date.now() + 1));
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [until, expired, refetch, busy]);
  const ended = !!until && (expired === until || Date.parse(until) <= Date.now());
  const task = ended ? null : held;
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
      {!advancing && !unconfirmed && !denied && !data && (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
      {!advancing && !unconfirmed && (denied || ended) && (
        <WorkPanel>
          <p role="alert">{ended ? "انتهت مهلة الحجز." : "تعذّر تأكيد حجز هذه المهمة لحسابك."}</p>
          <Button
            busy={query.isFetching}
            onClick={async () => {
              await refetch();
              record.reset();
              release.reset();
            }}
          >
            تحديث المهمة
          </Button>
        </WorkPanel>
      )}
      {task && (
        <TaskCard
          // نتيجة جديدة تعني اتصالاً جديداً من أوله
          key={`${task.id} ${task.heldUntil} ${task.calls.length}`}
          task={task}
          busy={busy}
          error={(record.variables?.number === task.number ? record.error : null) ?? release.error}
          onCall={(call) => {
            if (Date.parse(task.heldUntil) > Date.now())
              record.mutate({
                ...call,
                number: task.number,
                expectedTaskId: task.id,
                expectedHeldUntil: task.heldUntil,
              });
          }}
          onRelease={() => {
            if (Date.parse(task.heldUntil) > Date.now())
              release.mutate({ expectedTaskId: task.id, expectedHeldUntil: task.heldUntil });
          }}
          onConfirmed={() => advance()}
        />
      )}
      {reads && task?.kind === "courier_waiting" && (
        <DeliveryProofPanel key={task.id} number={task.number} />
      )}
      {reads && (task?.kind === "courier_waiting" || task?.kind === "carrier_partial") && (
        <ShipmentAmountsPanel key={`amounts-${task.id}`} number={task.number} withAsk />
      )}
      {!busy && !advancing && !unconfirmed && !denied && data && !data.task && (
        <NoTask state={data} onTake={() => advance()} />
      )}
      <SilentCarriers />
    </Page>
  );
}
