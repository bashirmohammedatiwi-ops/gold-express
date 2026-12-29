"use client";

import type { OwnOpeningPage } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import Link from "next/link";
import { ButtonLink, Callout, textLink } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import { openingWaits, ownOpeningQuery } from "./queries";

const OLD_BALANCE = "/money/old";

/** ما نُقل له من النظام القديم، بعد ما صُحح فيه */
export const oldBalanceOf = ({ balance, correctedBy }: NonNullable<OwnOpeningPage["statement"]>) =>
  balance + correctedBy;

/** بطاقة إذا انتظرنا جوابه، وسطر بعدها ليعود إلى كشفه متى شاء */
export function OldBalance({ onlyWaiting = false }: { onlyWaiting?: boolean }) {
  const page = useQuery(ownOpeningQuery).data;
  if (!page || (!page.statement && page.requests.length === 0)) return null;
  if (!openingWaits(page)) {
    return onlyWaiting ? null : (
      <p>
        <Link href={OLD_BALANCE} className={textLink}>
          رصيدك من النظام القديم
        </Link>
      </p>
    );
  }
  const now = page.statement && oldBalanceOf(page.statement);
  return (
    <Callout
      icon={History}
      title={
        now === null || page.requests.length > 0
          ? "في رصيدك القديم تصحيح ينتظر موافقتك"
          : `رصيدك من النظام القديم: ${now < 0 ? "عليك" : "لك"} ${formatMoney(Math.abs(now))}`
      }
      detail="راجعه، ثم وافق عليه أو قل لنا ما الخطأ."
      actions={
        <ButtonLink variant="primary" href={OLD_BALANCE}>
          افتحه
        </ButtonLink>
      }
    />
  );
}
