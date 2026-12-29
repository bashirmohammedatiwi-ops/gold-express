"use client";

import { can, type ValueCheck } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRef, useState } from "react";
import { PhotoStrip } from "@/components/photo-strip";
import { Button, FormError, Notice, Panel, PanelTitle } from "@/components/ui";
import { api } from "@/lib/api";
import { formatMoment, formatMoney } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";
import { valueChecksQuery } from "@/lib/work-queries";

/** قيمتها عالية، والمندوب واقف عند التاجر ينتظر من يوافق على أخذها */
export function ValueChecks({ branchId, scope }: { branchId: string; scope: string }) {
  const me = useMe();
  const allowed = can(me, "pickups.approve");
  const query = useQuery({
    ...valueChecksQuery,
    queryKey: [...valueChecksQuery.queryKey, scope],
    enabled: allowed,
    retry: false,
    refetchOnMount: "always",
  });
  if (!allowed) return null;
  if (query.isError || query.isPaused)
    return (
      <Notice tone="warn">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span role="alert">تعذّر تحديث موافقات الاستلام.</span>
          <Button
            variant="secondary"
            busy={query.isFetching}
            disabled={query.isPaused}
            onClick={() => void query.refetch()}
          >
            إعادة المحاولة
          </Button>
        </div>
      </Notice>
    );
  if (!query.isSuccess || !query.isFetchedAfterMount || query.isPlaceholderData)
    return <p role="status">جارٍ التحقق من موافقات الاستلام…</p>;
  const waiting = query.data.filter(
    (check) =>
      (!branchId || check.branchId === Number(branchId)) &&
      (me.scope !== "branch" || me.branchId === check.branchId),
  );
  if (waiting.length === 0) return null;
  return (
    <Panel waiting>
      <PanelTitle>المندوب ينتظر موافقتك</PanelTitle>
      <ul className="divide-y divide-line px-5 pb-2">
        {waiting.map((check) => (
          <li key={`${check.id}:${check.value}:${check.photo?.id}`} className="py-4">
            <Check check={check} busy={query.isFetching} />
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Check({ check, busy }: { check: ValueCheck; busy: boolean }) {
  const canSee = can(useMe(), "shipments.read");
  const [image, setImage] = useState<"loading" | "failed" | "ready">("loading");
  const [attempt, setAttempt] = useState(0);
  const lock = useRef(false);
  const { id, number, value, seal, photo, merchantName, recipientName } = check;
  const decide = useSave((agrees: boolean) =>
    api(`/pickup-checks/${id}`, { method: "POST", body: { agrees, value } }),
  );
  const disabled = busy || decide.isPending || decide.isSuccess || image !== "ready";
  function answer(agrees: boolean) {
    if (disabled || !canSee || !photo || lock.current) return;
    lock.current = true;
    decide.mutate(agrees, {
      onError: () => {
        lock.current = false;
      },
    });
  }
  return (
    <div className="flex flex-wrap items-start gap-4">
      {photo && canSee && (
        <div
          key={attempt}
          onLoadCapture={() => setImage("ready")}
          onErrorCapture={() => setImage("failed")}
        >
          <PhotoStrip photos={[photo]} />
        </div>
      )}
      <div className="min-w-0 basis-56 grow wrap-anywhere">
        <p className="text-2xl font-bold tabular-nums">{formatMoney(value)}</p>
        <p className="font-semibold">
          {[merchantName, recipientName && `إلى ${recipientName}`].filter(Boolean).join("، ")}
        </p>
        <p className="text-sm text-muted">
          {check.askedByName}، {formatMoment(check.askedAt)}. الختم <bdi dir="ltr">{seal}</bdi>،{" "}
          {canSee ? (
            <Link prefetch={false} href={`/shipments/${number}`} className="text-link underline">
              <bdi dir="ltr">{number}</bdi>
            </Link>
          ) : (
            <bdi dir="ltr">{number}</bdi>
          )}
        </p>
      </div>
      <div className="grid min-w-0 gap-2.5">
        {!canSee ? (
          <Notice tone="warn">مراجعة الصورة تتطلب صلاحية قراءة الشحنات.</Notice>
        ) : image === "failed" ? (
          <div role="alert">
            تعذّر تحميل الصورة.{" "}
            <Button
              variant="secondary"
              onClick={() => {
                setImage("loading");
                setAttempt(attempt + 1);
              }}
            >
              أعد تحميل الصورة
            </Button>
          </div>
        ) : photo ? (
          <div className="flex flex-wrap gap-2.5">
            <Button
              disabled={disabled}
              busy={decide.isPending && decide.variables === true}
              onClick={() => answer(true)}
            >
              وافق على أخذها
            </Button>
            <Button
              variant="secondary"
              disabled={disabled}
              busy={decide.isPending && decide.variables === false}
              onClick={() => answer(false)}
            >
              لا تأخذها
            </Button>
          </div>
        ) : (
          <Notice tone="warn">الصورة في الطريق من هاتف المندوب.</Notice>
        )}
        <FormError error={decide.error} />
      </div>
    </div>
  );
}
