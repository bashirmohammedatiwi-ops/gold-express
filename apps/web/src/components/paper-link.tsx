import type { Paper, PaperKind } from "@dahab/shared";
import Link from "next/link";
import type { ReactNode } from "react";
import { textLink } from "./ui";

/** أين تُفتح كل ورقة */
const PAGES: Record<PaperKind, (id: string) => string> = {
  shipment: (number) => `/shipments/${number}`,
  closing: (id) => `/cash/${id}`,
  transfer: (id) => `/remit/${id}`,
  check: (id) => `/box?check=${id}`,
  payout: (id) => `/payouts?view=done&id=${id}`,
  expense: (id) => `/expenses?id=${id}`,
  case: (id) => `/cases/${id}`,
  charge: (id) => `/charges/${id}`,
  advance: (id) => `/advances?id=${id}`,
  carrier: (id) => `/carriers/${id}/account`,
  opening: (id) => `/openings/${id}`,
};

/** الورقة وراء حركة في الدفتر. ما لا ورقة له يبقى نصاً */
export const PaperLink = ({ paper, children }: { paper: Paper | null; children: ReactNode }) =>
  paper ? (
    <Link href={PAGES[paper.kind](paper.id)} className={textLink}>
      {children}
    </Link>
  ) : (
    <span className="font-semibold">{children}</span>
  );
