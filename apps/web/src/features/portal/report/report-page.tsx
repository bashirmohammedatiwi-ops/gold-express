"use client";

import { GOVERNORATES, type OwnBusinessReport } from "@dahab/shared";
import { keepPreviousData, queryOptions, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { NamedOptions } from "@/components/choices";
import { FiltersButton } from "@/components/filters-button";
import {
  DateField,
  Headline,
  Lines,
  ListState,
  Panel,
  PanelTitle,
  SelectField,
  Strip,
  Table,
  Toggle,
  textLink,
} from "@/components/ui";
import { queryString } from "@/lib/api";
import { useFilters } from "@/lib/filters";
import { formatMoney, formatNumber, isoDate, namedDay } from "@/lib/format";
import { own } from "../api";
import { useMember } from "../queries";
import { PortalPage } from "../shell/page";
import { ChannelReport } from "./channel-report";

interface Days {
  from: string;
  to: string;
}
const reportQuery = (asked: Days & { storeId: string }) =>
  queryOptions({
    queryKey: ["own-report", asked],
    queryFn: () => own<OwnBusinessReport>(`/report${queryString({ ...asked })}`),
    placeholderData: keepPreviousData,
  });

/** أول هذا الشهر، أو الشهر قبله بـ back */
function firstOfMonth(back = 0): string {
  const [year = 0, month = 1] = isoDate().split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 - back, 1)).toISOString().slice(0, 10);
}
const dayBefore = (on: string): string =>
  new Date(Date.parse(on) - 86_400_000).toISOString().slice(0, 10);

const periods = (): { name: string; days: Days }[] => [
  { name: "آخر 7 أيام", days: { from: isoDate(-6), to: isoDate() } },
  { name: "آخر 30 يوماً", days: { from: isoDate(-29), to: isoDate() } },
  { name: "هذا الشهر", days: { from: firstOfMonth(), to: isoDate() } },
  { name: "الشهر الماضي", days: { from: firstOfMonth(1), to: dayBefore(firstOfMonth()) } },
];
const DEFAULT_DAYS: Days = { from: isoDate(-29), to: isoDate() };

/** طلبات أيام يختارها، وما صار بها. كل عدد يفتح طلباته */
export function ReportPage() {
  const { stores } = useMember();
  const [filters, setFilters] = useFilters("from", "to", "storeId");
  const { storeId } = filters;
  const from = filters.from || DEFAULT_DAYS.from;
  const to = filters.to || DEFAULT_DAYS.to;
  const query = useQuery(reportQuery({ from, to, storeId }));
  const report = query.data;
  const known = periods();
  const isKnown = known.some(({ days }) => days.from === from && days.to === to);
  const ordersOf = (section: Record<string, string>) =>
    `/orders${queryString({ ...section, from, to, storeId })}`;
  return (
    <PortalPage
      title="التقرير"
      description={`ما أضفته من ${namedDay(from)} إلى ${namedDay(to)}`}
      download={{ name: "my-report", filters: { from, to, storeId } }}
      header={
        report &&
        report.created > 0 && (
          <div className="pb-5">
            <Headline
              value={report.arrivedPerHundred ?? "…"}
              label="وصل من كل 100 طلب انتهى"
              figures={[
                { label: "أضفتها", value: formatNumber(report.created) },
                {
                  label: "وصلت",
                  value: formatNumber(report.arrived),
                  href: ordersOf({ place: "arrived" }),
                },
                {
                  label: "رجعت",
                  value: formatNumber(report.returned),
                  href: ordersOf({ view: "returned" }),
                },
                {
                  label: "لم تصل بعد",
                  value: formatNumber(report.running),
                  href: ordersOf({ view: "running" }),
                },
              ]}
            />
          </div>
        )
      }
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <Strip>
          {known.map(({ name, days }) => (
            <Toggle
              key={name}
              pressed={days.from === from && days.to === to}
              onChange={() => setFilters({ ...days })}
            >
              {name}
            </Toggle>
          ))}
        </Strip>
        <FiltersButton
          title="أي أيام؟"
          empty="أيام أخرى"
          chosen={[
            stores.find(({ id }) => String(id) === storeId)?.name,
            !isKnown && `${namedDay(from)} إلى ${namedDay(to)}`,
          ]}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <DateField
              label="أضفتها من يوم"
              value={from}
              max={to}
              onChange={(event) => setFilters({ from: event.target.value })}
            />
            <DateField
              label="إلى يوم"
              value={to}
              min={from}
              onChange={(event) => setFilters({ to: event.target.value })}
            />
          </div>
          {stores.length > 1 && (
            <SelectField
              label="المتجر"
              value={storeId}
              onChange={(event) => setFilters({ storeId: event.target.value })}
            >
              <option value="">كل المتاجر</option>
              <NamedOptions items={stores} />
            </SelectField>
          )}
        </FiltersButton>
      </div>
      {report && report.created > 0 && !query.error ? (
        <div className="grid items-start gap-4.5 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="grid min-w-0 gap-4.5 max-lg:order-last">
            {/* من لا يكتب قناة البيع لا يستفيد من سطر واحد «غير محدد» فيه كل طلباته */}
            {report.channels.some(({ channelId }) => channelId !== null) && (
              <ChannelReport channels={report.channels} ordersOf={ordersOf} />
            )}
            <Split
              title="المحافظات"
              rows={report.governorates.map(({ governorate, ...counts }) => ({
                ...counts,
                name: GOVERNORATES[governorate],
                section: { governorate },
              }))}
              ordersOf={ordersOf}
            />
            {report.stores.length > 1 && (
              <Split
                title="المتاجر"
                rows={report.stores.map(({ storeId: id, storeName, ...counts }) => ({
                  ...counts,
                  name: storeName ?? "بلا متجر",
                  section: id === null ? undefined : { storeId: String(id) },
                }))}
                ordersOf={ordersOf}
              />
            )}
          </div>
          <div className="grid min-w-0 gap-4.5">
            <Money report={report} />
            {report.reasons.length > 0 && <Reasons report={report} ordersOf={ordersOf} />}
          </div>
        </div>
      ) : (
        <Panel>
          <ListState query={query} empty emptyText="لم تضف طلباً في هذه الأيام." />
        </Panel>
      )}
    </PortalPage>
  );
}

type OrdersOf = (section: Record<string, string>) => string;
type SplitRow = Pick<OwnBusinessReport, "created" | "arrived" | "returned"> & {
  name: string;
  /** ما يفتح طلباتها وحدها. طلبات بلا متجر لا فلتر لها */
  section: Record<string, string> | undefined;
};

const Split = ({
  title,
  rows,
  ordersOf,
}: {
  title: string;
  rows: SplitRow[];
  ordersOf: OrdersOf;
}) => (
  <Panel>
    <PanelTitle>{title}</PanelTitle>
    <Table head={["", "أضفتها", "وصلت", "رجعت"]}>
      {rows.map(({ name, created, arrived, returned, section }) => (
        <tr key={name}>
          <td className="font-semibold max-md:basis-full">{name}</td>
          <td className="tabular-nums">
            <Counted of={created} href={section && ordersOf({ ...section, view: "created" })} />
          </td>
          <td className="tabular-nums">
            <Counted of={arrived} href={section && ordersOf({ ...section, place: "arrived" })} />
          </td>
          <td className="tabular-nums">
            <Counted of={returned} href={section && ordersOf({ ...section, view: "returned" })} />
          </td>
        </tr>
      ))}
    </Table>
  </Panel>
);

const Counted = ({ of, href }: { of: number; href: string | undefined }) =>
  of > 0 && href ? (
    <Link href={href} className={textLink}>
      {formatNumber(of)}
    </Link>
  ) : (
    formatNumber(of)
  );

/** مما وصل وحده. وما دُفع له فعلاً في كشوفه، فلا يختلط الرقمان */
const Money = ({
  report: { collected, fees, net, cancelled, lost },
}: {
  report: OwnBusinessReport;
}) => (
  <Panel>
    <PanelTitle>مال ما وصل</PanelTitle>
    <div className="grid gap-3 px-5 pb-5">
      <Lines
        items={[
          ["دفعه الزبائن", formatMoney(collected)],
          ...(fees === null || net === null
            ? []
            : ([
                ["أجرة التوصيل", formatMoney(fees)],
                ["الصافي لك", formatMoney(net)],
              ] as const)),
        ]}
      />
      {(cancelled > 0 || lost > 0) && (
        <p className="text-sm text-muted">
          {[
            cancelled > 0 && `ألغيت: ${formatNumber(cancelled)}`,
            lost > 0 && `ضاعت أو تلفت: ${formatNumber(lost)}`,
          ]
            .filter(Boolean)
            .join("، ")}
        </p>
      )}
    </div>
  </Panel>
);

function Reasons({
  report: { reasons },
  ordersOf,
}: {
  report: OwnBusinessReport;
  ordersOf: OrdersOf;
}) {
  const most = Math.max(...reasons.map(({ count }) => count));
  return (
    <Panel>
      <PanelTitle>لماذا رجعت</PanelTitle>
      <ul className="grid gap-3.5 px-5 pb-5">
        {reasons.map(({ reason, text, count }) => (
          <li key={text}>
            <span className="flex items-center justify-between gap-3">
              {reason ? (
                <Link href={ordersOf({ view: "returned", reason })} className={textLink}>
                  {text}
                </Link>
              ) : (
                text
              )}
              <b className="tabular-nums">{formatNumber(count)}</b>
            </span>
            <span aria-hidden className="mt-1 block h-2 rounded-pill bg-sand">
              <span
                className="block h-full rounded-pill bg-return"
                style={{ width: `${(count / most) * 100}%` }}
              />
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
