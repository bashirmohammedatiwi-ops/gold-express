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
import { useFilters } from "@/lib/filters";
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

const focusOptions = [
  { key: "", label: "الكل", matches: (_row: CourierRow) => true },
  { key: "long", label: "عهد متأخرة", matches: (row: CourierRow) => row.heldLong > 0 },
  { key: "return", label: "إرجاع اليوم", matches: (row: CourierRow) => row.mustReturn > 0 },
  {
    key: "unassigned",
    label: "بلا مناطق",
    matches: (row: CourierRow) => row.areas.length === 0 && row.isActive,
  },
] as const;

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
  const [{ focus }, setFilters] = useFilters("branchId", "focus");
  const active = focusOptions.find((item) => item.key === focus) ?? focusOptions[0];
  const term = search.trim().toLowerCase();
  const matching = couriers.filter(
    (row) =>
      !term ||
      [row.courierName, row.main?.name, ...row.areas.map((area) => area.name)].some((text) =>
        text?.toLowerCase().includes(term),
      ),
  );
  const shown = matching.filter(active.matches);
  if (active.key === "long") shown.sort((a, b) => b.heldLong - a.heldLong);
  if (active.key === "return") shown.sort((a, b) => b.mustReturn - a.mustReturn);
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
        {couriers.length > 0 && (
          <div className="grid grid-cols-1 gap-2 border-b border-line p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <fieldset
                className="flex min-w-0 flex-wrap gap-1 rounded-control bg-sand p-1"
                aria-label="متابعة المندوبين"
              >
                {focusOptions.map(({ key, label, matches }) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active.key === key}
                    onClick={() => setFilters({ focus: key })}
                    className="min-h-11 flex-auto rounded-field px-3 text-sm font-semibold text-muted aria-pressed:bg-panel aria-pressed:text-link aria-pressed:shadow-sm"
                  >
                    {label}{" "}
                    <span className="tabular-nums">
                      {formatNumber(matching.filter(matches).length)}
                    </span>
                  </button>
                ))}
              </fieldset>
              <SearchInput
                label="اسم المندوب أو الرئيسي أو المنطقة"
                value={search}
                onChange={setSearch}
              />
            </div>
            {(term || active.key) && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
                <p>
                  {active.key === "long" && (
                    <>معهم شحنات لأكثر من {counted(longHours, "hour", "object")}، الأكثر أولاً. </>
                  )}
                  التصفية للجدول فقط، والتنزيل يشمل الفرع.
                </p>
                <button
                  className={textLink}
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setFilters({ focus: "" });
                  }}
                >
                  مسح التصفية
                </button>
              </div>
            )}
          </div>
        )}
        {shown.length > 0 && (
          <Table head={["المندوب", "الحالة", "معه", "سلّم اليوم", "الحمولة ومناطقه", ""]}>
            {shown.map((row) => (
              <tr key={row.courierId}>
                <td className="whitespace-nowrap">
                  <b className="font-semibold">{row.courierName}</b>
                  {row.main && (
                    <span className="block text-xs text-muted">{underText(row.main.name)}</span>
                  )}
                </td>
                <td data-beside>
                  <CourierBadge courier={row} />
                  {row.leavesNext && (
                    <span className="block text-xs text-muted">مجاز في اليوم القادم</span>
                  )}
                </td>
                <td className="whitespace-nowrap tabular-nums">
                  <b>{formatNumber(row.held)}</b>
                  <span className="block text-xs text-muted">{formatMoney(row.heldValue)}</span>
                  <Older ages={row.ages} />
                  {row.mustReturn > 0 && (
                    <span className="block text-xs text-muted">
                      تعود اليوم · {formatNumber(row.mustReturn)}
                    </span>
                  )}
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
          emptyText={
            couriers.length ? "لا يوجد مندوب يطابق التصفية." : "لا يوجد مندوب في هذا الفرع بعد."
          }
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

/** ما بقي معه من أيام سابقة. ما من اليوم لا يُذكر، وما تجاوز المدة سطره وحده بعدها */
function Older({ ages }: { ages: number[] }) {
  const older = ages
    .slice(1, -1)
    .flatMap((count, index) =>
      count > 0
        ? [`${formatNumber(count)} من ${index === 0 ? "أمس" : counted(index + 1, "day", "object")}`]
        : [],
    );
  if (older.length === 0) return null;
  return <span className="block text-xs text-muted">منها {older.join("، ")}</span>;
}
