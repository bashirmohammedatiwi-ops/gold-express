"use client";

import { type CourierRow, can, counted } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import Link from "next/link";
import { useState } from "react";
import { Page } from "@/components/page";
import {
  Headline,
  ListState,
  Menu,
  MenuButton,
  OpenLink,
  Panel,
  SearchInput,
  Table,
  textLink,
} from "@/components/ui";
import type { WorkBranch } from "@/components/with-branch";
import { queryString } from "@/lib/api";
import { formatMoney, formatNumber } from "@/lib/format";
import { couriersQuery, useMe } from "@/lib/queries";
import { courierRowsQuery } from "@/lib/work-queries";
import { WaitingReports } from "./courier-reports";
import { CourierBadge } from "./courier-state";
import { LeavesPanel } from "./leaves-panel";
import { MainCourierDialog, underText } from "./main-courier";
import { NewPhones } from "./new-phones";
import { PayDialog } from "./pay-dialog";
import { SetupDialog } from "./setup-dialog";

/** تُرى كلها بنظرة، فلا يلزم بحث */
const FEW = 12;

/** مندوبو الفرع: ما مع كل واحد الآن وعمره، وحمولته ومناطقه، وإجازاتهم */
export function CouriersBoard({ branch: { id, name, back } }: { branch: WorkBranch }) {
  const me = useMe();
  const mayManage = can(me, "couriers.supervise");
  const setsPay = can(me, "cash.approve");
  const query = useQuery(courierRowsQuery(id));
  const today = new Map(useQuery(couriersQuery(id)).data?.map((row) => [row.id, row]));
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<CourierRow>();
  const [paying, setPaying] = useState<CourierRow>();
  const [placing, setPlacing] = useState<CourierRow>();
  const couriers = query.data ?? [];
  const shown = couriers.filter(({ courierName }) => courierName.includes(search.trim()));
  const longHours = couriers[0]?.longHours ?? 0;
  const total = (pick: (row: CourierRow) => number) =>
    couriers.reduce((sum, row) => sum + pick(row), 0);
  return (
    <Page
      title="المندوبون"
      description={name}
      {...(back && { back })}
      download={{ name: "couriers", filters: { branchId: id } }}
      header={
        query.data &&
        couriers.length > 0 && (
          <Headline
            value={formatNumber(total(({ held }) => held))}
            label="شحنة مع المندوبين الآن"
            figures={[
              { label: "قيمتها (د.ع)", value: formatNumber(total(({ heldValue }) => heldValue)) },
              {
                label: `أكثر من ${counted(longHours, "hour", "object")}`,
                value: formatNumber(total(({ heldLong }) => heldLong)),
                href: heldLongHref({ atBranchId: id }, longHours),
                isAlert: total(({ heldLong }) => heldLong) > 0,
              },
              { label: "تعود اليوم", value: formatNumber(total(({ mustReturn }) => mustReturn)) },
            ]}
          />
        )
      }
    >
      {(mayManage || can(me, "cases.decide")) && <WaitingReports branchId={id} />}
      <NewPhones branchId={id} />
      <Panel>
        {couriers.length > FEW && (
          <div className="p-4">
            <SearchInput label="اسم المندوب" value={search} onChange={setSearch} />
          </div>
        )}
        {shown.length > 0 && (
          <Table
            head={["المندوب", "الحالة", "معه", "سلّم اليوم", "أعمار ما معه", "الحمولة ومناطقه", ""]}
          >
            {shown.map((row) => (
              <tr key={row.courierId}>
                <td className="whitespace-nowrap">
                  <b className="font-semibold">{row.courierName}</b>
                  {row.main && (
                    <span className="block text-xs text-muted">{underText(row.main.name)}</span>
                  )}
                </td>
                <td>
                  <CourierBadge courier={row} />
                  {row.leavesNext && (
                    <span className="block text-xs text-muted">مجاز في اليوم القادم</span>
                  )}
                </td>
                <td className="whitespace-nowrap tabular-nums">
                  <b>{formatNumber(row.held)}</b>
                  <span className="block text-xs text-muted">{formatMoney(row.heldValue)}</span>
                  {row.heldLong > 0 && (
                    <Link
                      href={heldLongHref({ courierId: row.courierId }, row.longHours)}
                      className="block text-xs font-semibold text-bad hover:underline"
                    >
                      {formatNumber(row.heldLong)} منذ أكثر من{" "}
                      {counted(row.longHours, "hour", "object")}
                    </Link>
                  )}
                </td>
                <td className="tabular-nums">
                  {formatNumber(today.get(row.courierId)?.deliveredToday ?? 0)}
                </td>
                <td>
                  <Ages ages={row.ages} />
                </td>
                <td>
                  <span className="tabular-nums">{formatNumber(row.load)} في اليوم</span>
                  <span className="block max-w-52 truncate text-xs text-muted">
                    {row.areas.map((area) => area.name).join("، ") || "بلا مناطق محددة"}
                  </span>
                </td>
                <td className="text-end whitespace-nowrap">
                  {(mayManage || setsPay) && (
                    <Menu
                      label={
                        <>
                          تعديل<span className="sr-only"> {row.courierName}</span>
                        </>
                      }
                      className={clsx("inline-flex h-11 items-center gap-1 px-3", textLink)}
                    >
                      {mayManage && (
                        <MenuButton onPick={() => setEditing(row)}>حمولته ومناطقه</MenuButton>
                      )}
                      {mayManage && (
                        <MenuButton onPick={() => setPlacing(row)}>مندوبه الرئيسي</MenuButton>
                      )}
                      {setsPay && (
                        <MenuButton onPick={() => setPaying(row)}>أجره وحد نقده</MenuButton>
                      )}
                    </Menu>
                  )}
                  <OpenLink href={`/couriers/${row.courierId}`} label={`يوم ${row.courierName}`} />
                </td>
              </tr>
            ))}
          </Table>
        )}
        <ListState
          query={query}
          empty={shown.length === 0}
          emptyText={search ? "لا يوجد مندوب بهذا الاسم." : "لا يوجد مندوب في هذا الفرع بعد."}
        />
      </Panel>
      <LeavesPanel branchId={id} couriers={couriers} mayManage={mayManage} />
      {editing && (
        <SetupDialog courier={editing} branchId={id} onClose={() => setEditing(undefined)} />
      )}
      {placing && (
        <MainCourierDialog
          courier={placing}
          couriers={couriers}
          onClose={() => setPlacing(undefined)}
        />
      )}
      {paying && <PayDialog courier={paying} onClose={() => setPaying(undefined)} />}
    </Page>
  );
}

const heldLongHref = (whose: { atBranchId: number } | { courierId: string }, hours: number) =>
  `/shipments${queryString({ ...whose, withCourierHours: hours })}`;

const sinceDay = (day: number): string => {
  if (day === 1) return "من اليوم";
  return day === 2 ? "من أمس" : `من ${counted(day - 1, "day", "object")}`;
};

/** كم شحنة في يومها الأول والثاني وهكذا. آخرها ما تجاوز المدة */
function Ages({ ages }: { ages: number[] }) {
  const shown = ages.flatMap((count, index) => (count > 0 ? [{ count, day: index + 1 }] : []));
  if (shown.length === 0) return <span className="text-xs text-muted">لا شيء</span>;
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs whitespace-nowrap">
      {shown.map(({ count, day }) => (
        <span key={day} className={day === ages.length ? "font-semibold text-bad" : ""}>
          {sinceDay(day)}: <b className="tabular-nums">{formatNumber(count)}</b>
        </span>
      ))}
    </span>
  );
}
