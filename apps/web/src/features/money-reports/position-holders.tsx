"use client";

import {
  ACCOUNTS,
  dayOfText,
  POSITION_ITEMS,
  type PositionAccount,
  type PositionItem,
} from "@dahab/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Trail } from "@/components/trail";
import { ListState, Pages, Panel, Table, textLink } from "@/components/ui";
import { queryString } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { positionAccountsQuery } from "@/lib/report-queries";

const SIZE = 50;

/** أين يُرى كل حساب بحركاته. ما لا شاشة لحسابه يبقى اسماً */
function pageOf(row: PositionAccount, day: string): string | undefined {
  const month = `${day.slice(0, 7)}-01`;
  const { kind, accountId, branchId, userId, merchantId } = row;
  if (kind === "cash_box") {
    const id = String(accountId);
    return `/box/statement${queryString({ id, branchId, from: month, to: day })}`;
  }
  if (kind === "courier_cash" || kind === "courier_commission") return `/couriers/${userId}`;
  if (kind === "cash_in_transit") return "/remit";
  if (kind === "carrier_due") return `/carriers/${merchantId}/account`;
  if (kind === "merchant_due" || kind === "merchant_advance")
    return `/merchants/${merchantId}/money`;
  if (kind === "customer_deposit" || kind === "difference") return "/cases";
  if (kind === "employee_debt") return "/charges";
  if (kind === "opening_balance" || kind === "bank" || kind === "old_cash") return undefined;
  return `/reports/profits${queryString({
    ...(branchId === null ? { office: "true" } : { branchId }),
    from: month,
    to: day,
  })}`;
}

/** أصحاب بند من الموقف المالي، الأكبر أولاً */
export function PositionHolders({
  day,
  item,
  page,
  back,
  onPage,
}: {
  day: string;
  item: PositionItem;
  page: string;
  back: string;
  onPage: (page: string) => void;
}) {
  const query = useQuery({
    ...positionAccountsQuery({ day, item, page }),
    placeholderData: keepPreviousData,
  });
  const { data } = query;
  const kinds = new Set(data?.items.map(({ kind }) => kind));
  const hasBranch = data?.items.some(({ branchName }) => branchName !== null);
  return (
    <>
      <Trail steps={[["الموقف المالي", back]]}>{POSITION_ITEMS[item].label}</Trail>
      <Panel className={hasBranch || kinds.size > 1 ? undefined : "max-w-2xl"}>
        {data && data.count > 0 && !query.isPlaceholderData && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-4">
            <span className="flex flex-col gap-1 text-xs text-muted">
              مجموع الحسابات (د.ع)
              <b className="figure text-xl text-ink">{formatNumber(data.total)}</b>
            </span>
            <span className="rounded-pill bg-brand-tint px-3 py-1 text-xs font-bold text-link">
              عدد الحسابات {formatNumber(data.count)}
            </span>
          </div>
        )}
        {data && data.items.length > 0 && (
          <Table
            head={[
              "الاسم",
              ...(kinds.size > 1 ? ["الحساب"] : []),
              ...(hasBranch ? ["الفرع"] : []),
              "المبلغ (د.ع)",
            ]}
            foot={
              data.count > 1 && (
                <tr>
                  <td>المجموع</td>
                  {kinds.size > 1 && <td />}
                  {hasBranch && <td />}
                  <td className="tabular-nums">{formatNumber(data.total)}</td>
                </tr>
              )
            }
          >
            {data.items.map((row) => {
              const href = pageOf(row, dayOfText(day));
              return (
                <tr key={row.accountId}>
                  <td className="min-w-40">
                    {href ? (
                      <Link href={href} className={textLink}>
                        {row.name}
                      </Link>
                    ) : (
                      <span className="font-semibold">{row.name}</span>
                    )}
                  </td>
                  {kinds.size > 1 && <td>{ACCOUNTS[row.kind].label}</td>}
                  {hasBranch && <td>{row.branchName ?? "الإدارة العامة"}</td>}
                  <td className="font-semibold tabular-nums">{formatNumber(row.amount)}</td>
                </tr>
              );
            })}
          </Table>
        )}
        <ListState
          query={query}
          empty={data?.items.length === 0}
          emptyText="لا أحد في هذا البند ذلك اليوم."
        />
        {data && data.count > SIZE && (
          <Pages
            page={Number(page) || 1}
            size={SIZE}
            total={data.count}
            onChange={(next) => onPage(String(next))}
          />
        )}
      </Panel>
    </>
  );
}
