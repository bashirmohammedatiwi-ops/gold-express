"use client";

import { ATTEMPT_SUCCESS_LABEL } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import Link from "next/link";
import { useState } from "react";
import {
  Badge,
  ListState,
  OpenLink,
  Pages,
  Panel,
  PanelTitle,
  Table,
  textLink,
} from "@/components/ui";
import { queryString } from "@/lib/api";
import { amountText, formatNumber, isoDate, namedDay, pastDay } from "@/lib/format";
import { branchBoardQuery } from "@/lib/queries";
import { useIsWide } from "@/lib/use-is-wide";
import { AttemptSuccess } from "./delivery-figures";
import type { HomeFilters } from "./stage-strip";

const PAGE_SIZE = 8;
/** على الهاتف كل فرع بطاقة، والبقية في شاشة الفروع */
const ON_PHONE = 3;

/** الأكثر حاجة للتدخل أولاً. الترتيب والتقسيم في السيرفر */
export function NeedyBranches({ filters: { regionId, day } }: { filters: HomeFilters }) {
  const [page, setPage] = useState(1);
  const isWide = useIsWide();
  const size = isWide ? PAGE_SIZE : ON_PHONE;
  const query = useQuery({
    ...branchBoardQuery({ regionId, day, page: isWide ? page : 1, size }),
    placeholderData: undefined,
  });
  const { data } = query;
  return (
    <Panel>
      <PanelTitle
        aside={
          <Link
            prefetch={false}
            href={`/branches${queryString({ regionId })}`}
            className={textLink}
          >
            {regionId ? "فروع الإقليم" : "كل الفروع"}
            {day && day !== isoDate() ? " اليوم" : ""}
          </Link>
        }
      >
        الفروع، الأحوج أولاً
      </PanelTitle>
      <p className="-mt-1 px-5 pb-3 text-muted">
        {data && `من لم ينتهِ يومه ${pastDay(data.closingDay)}، ثم الأكثر شحنات متأخرة`}
      </p>
      <ListState query={query} empty={data?.total === 0} emptyText="لا توجد فروع هنا." />
      {data && data.total > 0 && (
        <>
          <Table
            head={[
              "الفرع",
              ATTEMPT_SUCCESS_LABEL,
              "متأخرة",
              "في المخزن",
              "عند المندوبين",
              "المقبوض (د.ع)",
              `عمل ${namedDay(data.closingDay)}`,
              "",
            ]}
          >
            {data.items.map((branch) => (
              <tr key={branch.id}>
                <td className="font-semibold whitespace-nowrap">
                  {branch.name} <span className="ms-1 font-normal text-muted">{branch.code}</span>
                </td>
                <td>
                  <AttemptSuccess period={branch} />
                </td>
                <td className={clsx("font-semibold tabular-nums", branch.late > 0 && "text-bad")}>
                  {formatNumber(branch.late)}
                </td>
                <td className="tabular-nums">{formatNumber(branch.atWarehouse)}</td>
                <td className="tabular-nums">{formatNumber(branch.outNow)}</td>
                <td className="tabular-nums">{amountText(branch.collected)}</td>
                <td>
                  {branch.isYesterdayClosed !== null && (
                    <Badge tone={branch.isYesterdayClosed ? "good" : "bad"}>
                      {branch.isYesterdayClosed ? "انتهى" : "لم ينتهِ"}
                    </Badge>
                  )}
                </td>
                <td className="text-end">
                  <OpenLink href={`/branches/${branch.id}`} label={`فتح ${branch.name}`} />
                </td>
              </tr>
            ))}
          </Table>
          {isWide && <Pages page={page} size={size} total={data.total} onChange={setPage} />}
        </>
      )}
    </Panel>
  );
}
