"use client";

import { ADVANCE_CONDITIONS, type Advance } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ConditionList } from "@/components/condition-list";
import { BigAmount, More, textLink, WorkPanel } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { merchantAdvanceQuery } from "@/lib/money-queries";
import { useAdvanceDecisions } from "./advance-decisions";
import { AdvanceEvents, AdvanceFacts, AdvanceNotices } from "./advance-facts";
import { Quote } from "./quote";

/** سلفة واحدة أمام من يقررها: المبلغ ورأي الفرع والسقف وكيف حُسب، ثم القرار */
export function AdvanceWork({ item }: { item: Advance }) {
  const merchant = useQuery(merchantAdvanceQuery(item.merchantId)).data;
  const isUndecided = item.status === "requested" || item.status === "approved";
  const { main, more, dialog } = useAdvanceDecisions(item);
  return (
    <WorkPanel readFirst actions={main} more={more}>
      <BigAmount
        label={
          <Link href={`/merchants/${item.merchantId}/money`} className={textLink}>
            {item.status === "open" ? "بقي على " : ""}
            {item.merchantName}، {item.branchName}
          </Link>
        }
      >
        {formatNumber(item.status === "open" ? item.remaining : item.amount)}
      </BigAmount>
      <AdvanceNotices item={item} />
      <AdvanceFacts item={item} />
      {isUndecided && merchant?.quote && (
        <Quote quote={merchant.quote} most={merchant.ceiling}>
          <ConditionList conditions={merchant.conditions} labels={ADVANCE_CONDITIONS} />
        </Quote>
      )}
      <More label="ما حدث في السلفة">
        <AdvanceEvents id={item.id} />
      </More>
      {dialog}
    </WorkPanel>
  );
}
