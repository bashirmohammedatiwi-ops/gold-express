"use client";

import { ATTEMPT_SUCCESS_LABEL } from "@dahab/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { useState } from "react";
import {
  Badge,
  ButtonLink,
  ListState,
  OpenLink,
  Pages,
  Panel,
  PanelTitle,
  Table,
} from "@/components/ui";
import { amountText, formatNumber, pastDay } from "@/lib/format";
import { branchBoardQuery } from "@/lib/queries";
import { AttemptSuccess } from "./delivery-figures";
import type { HomeFilters } from "./stage-strip";

const PAGE_SIZE = 8;

/** الأكثر حاجة للتدخل أولاً. الترتيب والتقسيم في السيرفر */
export function NeedyBranches({ filters: { regionId, day } }: { filters: HomeFilters }) {
  const [page, setPage] = useState(1);
  const query = useQuery({
    ...branchBoardQuery({ regionId, day, page, size: PAGE_SIZE }),
    placeholderData: keepPreviousData,
  });
  const { data } = query;
  return (
    <Panel>
      <PanelTitle aside={<ButtonLink href="/branches">كل الفروع</ButtonLink>}>
        الفروع، الأكثر حاجة للتدخل أولاً
      </PanelTitle>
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
              `إقفال ${pastDay(data.closingDay)}`,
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
                      {branch.isYesterdayClosed ? "مقفل" : "لم يُقفل"}
                    </Badge>
                  )}
                </td>
                <td className="text-end">
                  <OpenLink href={`/branches/${branch.id}`} label={`فتح ${branch.name}`} />
                </td>
              </tr>
            ))}
          </Table>
          <Pages page={page} size={PAGE_SIZE} total={data.total} onChange={setPage} />
        </>
      )}
    </Panel>
  );
}
