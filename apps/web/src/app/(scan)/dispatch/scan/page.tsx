"use client";

import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { ButtonLink, ListState } from "@/components/ui";
import { PickScreen } from "@/features/dispatch/pick-screen";
import { isoDate } from "@/lib/format";
import { courierDayQuery } from "@/lib/work-queries";

/** إسناد مباشر: المندوب اختير، وكل ما يُمسح يدخل قائمته بعد اعتماده */
export default function DispatchScanPage() {
  const params = useSearchParams();
  const courierId = params.get("courierId") ?? "";
  const day = params.get("day") ?? isoDate();
  const courier = useQuery({ ...courierDayQuery(courierId), enabled: courierId !== "" });
  const back = `/dispatch?day=${day}`;
  if (!courier.data) {
    return (
      <main className="grid min-h-dvh place-content-center gap-4 text-center">
        {courierId === "" ? (
          <p>اختر المندوب أولاً من شاشة التوزيع.</p>
        ) : (
          <ListState query={courier} empty={false} emptyText="" />
        )}
        <ButtonLink href={back}>رجوع</ButtonLink>
      </main>
    );
  }
  return (
    <PickScreen
      courierId={courierId}
      courierName={courier.data.courierName}
      day={day}
      back={`${back}&branchId=${courier.data.branchId}`}
    />
  );
}
