"use client";

import {
  dayOfText,
  daysAgo,
  formatDate,
  POSITION_ITEM_CODES,
  POSITION_ITEMS,
  POSITION_SIDES,
  type Position,
  type PositionItem,
  type PositionSide,
} from "@dahab/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CircleCheck, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { AmountBars } from "@/components/amount-bars";
import { FilterDate, ListState, Notice, Panel, PanelTitle, textLink } from "@/components/ui";
import { PositionHolders } from "@/features/money-reports/position-holders";
import { ReportPage } from "@/features/reports/report-page";
import { queryString } from "@/lib/api";
import { useFilters } from "@/lib/filters";
import { formatNumber, isoDate } from "@/lib/format";
import { positionQuery } from "@/lib/report-queries";

/** أين مال الشركة في آخر يوم يُختار، ولمن هو. كل بند يُفتح إلى أصحابه */
export default function PositionPage() {
  const [chosen, set] = useFilters("day", "item", "page");
  const item = POSITION_ITEM_CODES.find((code) => code === chosen.item);
  const query = useQuery({ ...positionQuery(chosen.day), placeholderData: keepPreviousData });
  const { data } = query;
  // بلا يوم في الرابط يختاره السيرفر: آخر يوم يحق له
  const day = chosen.day || data?.day || daysAgo(0);
  const lastDay = data?.lastDay ?? null;
  const hrefOf = (code: PositionItem) =>
    `/reports/position${queryString({ day: chosen.day, item: code })}`;
  const holders = item && { day, item, page: chosen.page };
  return (
    <ReportPage
      name="position"
      filters={{ from: "", to: "", regionId: "", branchId: "", ...(holders ?? { day }) }}
      file={item ? "report-position-accounts" : "report-position"}
      onChange={() => {}}
      hasPeriod={false}
      hasPlace={false}
      headline={
        !item &&
        data && {
          value: formatNumber(data.totals.ours),
          label: `${POSITION_SIDES.ours} (د.ع)`,
          figures: [
            { label: POSITION_SIDES.owed, value: formatNumber(data.totals.owed) },
            { label: POSITION_SIDES.company, value: formatNumber(data.totals.company) },
          ],
        }
      }
      choices={
        <FilterDate
          label="آخر يوم"
          value={dayOfText(day)}
          max={lastDay ?? isoDate()}
          onChange={({ target }) => target.value && set({ day: target.value, page: "" })}
        />
      }
      countedBy={`كما كان الدفتر آخر ${formatDate(dayOfText(day))}. ما كُتب بعده بتاريخ ذلك اليوم داخل فيه.`}
    >
      {holders ? (
        <PositionHolders
          {...holders}
          back={`/reports/position${queryString({ day: chosen.day })}`}
          onPage={(page) => set({ page })}
        />
      ) : data ? (
        <>
          {lastDay !== null && (
            <Notice tone="neutral">
              آخر يوم تراه {formatDate(dayOfText(lastDay))}. بعده نقد لم تعدّه، في الطريق إليك أو في
              صندوقك، ولا يظهر لك كم هو قبل العدّ.
            </Notice>
          )}
          <Balanced position={data} />
          <div className="grid items-start gap-4.5 lg:grid-cols-2">
            <Side side="ours" position={data} hrefOf={hrefOf} />
            <div className="grid gap-4.5">
              <Side side="owed" position={data} hrefOf={hrefOf} />
              <Side side="company" position={data} hrefOf={hrefOf} />
            </div>
          </div>
        </>
      ) : (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
      {data && query.error && !holders && <ListState query={query} empty emptyText="" />}
    </ReportPage>
  );
}

/** الدفتر متوازن دائماً. إذا لم يتساوَ الطرفان فالخلل فيه لا في هذا التقرير */
function Balanced({ position: { totals, difference } }: { position: Position }) {
  if (difference === 0) {
    return (
      <Notice tone="good">
        <span className="flex items-start gap-2">
          <CircleCheck aria-hidden className="mt-1 size-4.5 shrink-0" />
          <span>
            الطرفان متساويان: <b className="tabular-nums">{formatNumber(totals.ours)}</b> عندنا
            ولنا، تساوي <b className="tabular-nums">{formatNumber(totals.owed)}</b> علينا مع{" "}
            <b className="tabular-nums">{formatNumber(totals.company)}</b> للشركة.
          </span>
        </span>
      </Notice>
    );
  }
  return (
    <Notice tone="bad">
      <span className="flex items-start gap-2">
        <TriangleAlert aria-hidden className="mt-1 size-4.5 shrink-0" />
        <span>
          بين الطرفين فرق <b className="tabular-nums">{formatNumber(difference)}</b>. افتح{" "}
          <Link href="/ledger-checks" className={textLink}>
            الفحص الليلي
          </Link>{" "}
          لتعرف من أي حساب.
        </span>
      </span>
    </Notice>
  );
}

function Side({
  side,
  position: { items, totals },
  hrefOf,
}: {
  side: PositionSide;
  position: Position;
  hrefOf: (item: PositionItem) => string;
}) {
  const mine = items.filter(({ item }) => POSITION_ITEMS[item].side === side);
  const shown = mine.filter(({ amount, count }) => amount !== 0 || count > 0);
  const empty = mine.filter((one) => !shown.includes(one));
  return (
    <Panel>
      <PanelTitle aside={<b className="tabular-nums">{formatNumber(totals[side])}</b>}>
        {POSITION_SIDES[side]}
      </PanelTitle>
      <AmountBars
        items={shown.map(({ item, amount }) => ({
          key: item,
          label: POSITION_ITEMS[item].label,
          amount,
          href: hrefOf(item),
        }))}
      />
      {empty.length > 0 && (
        <p className="px-5 pt-1 pb-4 text-xs text-muted">
          لا شيء في: {empty.map(({ item }) => POSITION_ITEMS[item].label).join("، ")}.
        </p>
      )}
    </Panel>
  );
}
