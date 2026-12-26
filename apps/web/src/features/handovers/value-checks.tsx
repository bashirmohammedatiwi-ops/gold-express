"use client";

import { can, type ValueCheck } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { PhotoStrip } from "@/components/photo-strip";
import { Button, FormError, Notice, Panel, PanelTitle } from "@/components/ui";
import { api } from "@/lib/api";
import { formatMoment, formatNumber } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";
import { valueChecksQuery } from "@/lib/work-queries";

/** قيمتها عالية، والمندوب واقف عند التاجر ينتظر من يوافق على أخذها */
export function ValueChecks({ branchId }: { branchId: string }) {
  const me = useMe();
  const { data = [] } = useQuery({
    ...valueChecksQuery,
    enabled: can(me, "pickups.approve"),
  });
  const waiting = data.filter((check) => !branchId || check.branchId === Number(branchId));
  if (waiting.length === 0) return null;
  return (
    <Panel waiting>
      <PanelTitle>المندوب ينتظر موافقتك</PanelTitle>
      <ul className="divide-y divide-line px-5 pb-2">
        {waiting.map((check) => (
          <li key={check.id} className="py-4">
            <Check check={check} />
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Check({ check }: { check: ValueCheck }) {
  const { id, number, value, seal, photo, merchantName, recipientName } = check;
  const decide = useSave((agrees: boolean) =>
    api(`/pickup-checks/${id}`, { method: "POST", body: { agrees, value } }),
  );
  return (
    <div className="flex flex-wrap items-start gap-5">
      {photo && <PhotoStrip photos={[photo]} />}
      <div className="min-w-56 flex-1">
        <p className="text-2xl font-bold tabular-nums">{formatNumber(value)}</p>
        <p className="font-semibold">
          {[merchantName, recipientName && `إلى ${recipientName}`].filter(Boolean).join("، ")}
        </p>
        <p className="text-sm text-muted">
          {check.askedByName}، {formatMoment(check.askedAt)}. الختم <bdi dir="ltr">{seal}</bdi>،{" "}
          <Link href={`/shipments/${number}`} className="text-link underline">
            <bdi dir="ltr">{number}</bdi>
          </Link>
        </p>
      </div>
      <div className="grid gap-2.5">
        {photo ? (
          <div className="flex flex-wrap gap-2.5">
            <Button busy={decide.isPending} onClick={() => decide.mutate(true)}>
              وافق على أخذها
            </Button>
            <Button
              variant="secondary"
              disabled={decide.isPending}
              onClick={() => decide.mutate(false)}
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
