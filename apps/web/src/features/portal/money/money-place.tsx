"use client";

import type { DuePlace } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Headline } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { PortalPage } from "../shell/page";
import { DueRows } from "./due-rows";
import { ownMoneyQuery } from "./queries";

export type MoneyPlace = Extract<DuePlace, "waiting" | "reserved" | "held">;
export const MONEY_PLACES: Record<MoneyPlace, { title: string; detail: string }> = {
  waiting: { title: "عند المندوبين", detail: "وصلت لزبائنك، ويصل نقدها إلى الفرع" },
  reserved: { title: "في كشف لم يُدفع بعد", detail: "محجوز لطلبك" },
  held: { title: "نتحقق منه", detail: "فيه مشكلة مفتوحة، أو رصيد قديم لم يُؤكد" },
};

/** طلبات رقم واحد من أرقام «المال» */
export function MoneyPlacePage({ place }: { place: MoneyPlace }) {
  const money = useQuery(ownMoneyQuery).data;
  const { title, detail } = MONEY_PLACES[place];
  return (
    <PortalPage
      title={title}
      description={detail}
      back={{ href: "/money", label: "إلى المال" }}
      download={{ name: "my-money", filters: { place } }}
      header={
        <div className="pb-5">
          <Headline value={money ? formatNumber(money[place]) : "…"} label="الصافي لك" />
        </div>
      }
    >
      <DueRows filter={{ place }} />
    </PortalPage>
  );
}
