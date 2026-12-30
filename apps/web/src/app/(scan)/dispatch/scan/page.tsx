"use client";
import { useSearchParams } from "next/navigation";
import { ButtonLink, ListState } from "@/components/ui";
import { useAvailable } from "@/features/dispatch/available";
import { PickScreen } from "@/features/dispatch/pick-screen";
import { queryString } from "@/lib/api";
import { isoDate } from "@/lib/format";

export default function DispatchScanPage() {
  const params = useSearchParams();
  const courierId = params.get("courierId") ?? "";
  const day = params.get("day") ?? isoDate();
  const valid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(courierId);
  const { issue, scope, branch, rows, state, validDay } = useAvailable(day, undefined, valid);
  const courier = rows.find((row) => row.courierId === courierId);
  const back = validDay ? `/dispatch${queryString({ day, branchId: branch })}` : "/dispatch";
  if (!courier) {
    return (
      <main className="grid min-h-dvh place-content-center gap-4 p-5 text-center">
        {issue ? (
          <p role="alert">{issue}</p>
        ) : (
          <ListState
            query={state}
            empty
            emptyText="المندوب غير متاح في فرعك لهذا اليوم. اختر مندوباً آخر."
          />
        )}
        <ButtonLink href={back} prefetch={false}>
          رجوع
        </ButtonLink>
      </main>
    );
  }
  const storageKey = `picks:v2:${scope}:${courierId}`;
  return (
    <PickScreen
      key={storageKey}
      storageKey={storageKey}
      courierId={courierId}
      courierName={courier.courierName}
      day={day}
      back={back}
    />
  );
}
