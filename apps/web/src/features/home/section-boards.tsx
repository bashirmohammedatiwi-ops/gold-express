"use client";

import { type Counted, can, countedParts, type Overview } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import {
  Eye,
  Headset,
  LifeBuoy,
  type LucideIcon,
  Route,
  ShieldAlert,
  Warehouse,
} from "lucide-react";
import Link from "next/link";
import { Dot, type DotTone, IconTile } from "@/components/ui";
import { openCases } from "@/features/cases/case-state";
import { queryString } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { ledgerChecksQuery } from "@/lib/money-queries";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { caseCountsQuery, followUpBoardQuery, ticketCountsQuery } from "@/lib/work-queries";

interface Board {
  name: string;
  icon: LucideIcon;
  href: string;
  value: string;
  /** المعدود ومكانه. بلا وصف له، فالوصف يتغير مع العدد */
  unit?: string;
  /** أهم ما يقال عنه الآن */
  tone: DotTone;
  note: string;
}

/** لوحة كل قسم على مستوى الشركة: كم فيه الآن، وهل تأخر منه شيء. وتُفتح من هنا */
export function SectionBoards({ data, branchId }: { data: Overview; branchId: string }) {
  const boards = useBoards(data, branchId);
  if (!boards.length) return null;
  return (
    <section aria-labelledby="boards" className="grid gap-3">
      <h2 id="boards" className="text-lg">
        لوحات الأقسام
      </h2>
      <ul className="grid grid-cols-2 gap-3 max-sm:gap-2 xl:grid-cols-3">
        {boards.map(({ name, icon, href, value, unit, tone, note }) => (
          <li key={name}>
            <Link
              prefetch={false}
              href={href}
              className="flex h-full items-center gap-3.5 card p-4 hover:border-link max-sm:p-3.5"
            >
              <span className="max-sm:hidden">
                <IconTile icon={icon} tone="brand" />
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold">{name}</span>
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <span className={clsx("figure", unit ? "text-xl" : "text-lg")}>{value}</span>
                  {unit && <span className="text-xs">{unit}</span>}
                </span>
                <span className="flex items-center gap-1.5 text-xs text-muted">
                  <Dot tone={tone} />
                  {note}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const counting = (count: number, noun: Counted, where: string): Pick<Board, "value" | "unit"> => {
  const [value, counted] = countedParts(count, noun);
  return { value, unit: `${counted} ${where}`.trim() };
};

/** متأخر بالأحمر مع عدده، وإلا فلا تأخير */
const lateness = (count: number, late: string, none: string): Pick<Board, "tone" | "note"> =>
  count > 0
    ? { tone: "bad", note: `${late}: ${formatNumber(count)}` }
    : { tone: "good", note: none };

function useBoards({ now }: Overview, branchId: string): Board[] {
  const me = useMe();
  const isWhole = branchId === "" && me.scope === "company";
  const at = branchId && `?branchId=${branchId}`;
  const mayFollow = can(me, "shipments.follow_up");
  const mayRead = can(me, "shipments.read");
  const maySupport = can(me, "tickets.work") || can(me, "audit.read");
  const mayAudit = isWhole && can(me, "money.read");
  const ticketScope = useTicketScope();
  const board = useQuery({
    ...followUpBoardQuery(branchId, ticketScope, me.id),
    enabled: mayFollow && !!ticketScope,
  });
  const tasks = mayFollow && ticketScope && board.isSuccess ? board.data : undefined;
  const counts = useQuery({
    ...caseCountsQuery(branchId, ticketScope, "", undefined, me.id),
    enabled: !!ticketScope && mayRead,
  });
  const cases = mayRead && ticketScope && counts.isSuccess ? counts.data : undefined;

  const support = useQuery({
    ...ticketCountsQuery(branchId, ticketScope),
    enabled: maySupport && !!ticketScope,
  });
  const tickets = support.isSuccess ? support.data : undefined;
  const nights = useQuery({ ...ledgerChecksQuery, enabled: mayAudit }).data;
  const boards: (Board | false | undefined)[] = [
    mayFollow &&
      tasks && {
        ...{
          name: "المتابعة",
          icon: Headset,
          href: `/follow-ups${queryString({ branchId, timing: tasks.waiting ? "waiting" : undefined })}`,
        },
        ...counting(tasks.waiting, "task", "في الانتظار"),
        ...lateness(tasks.untaken, "تجاوزت نصف ساعة", "لا تأخير يتجاوز نصف ساعة"),
      },
    mayRead &&
      cases && {
        ...{ name: "حل المشاكل", icon: ShieldAlert, href: `/cases${at}` },
        ...counting(openCases(cases.views), "case", "قيد الحل"),
        ...lateness(cases.late, "تجاوزت موعدها", "كلها في موعدها"),
      },
    maySupport &&
      tickets && {
        ...{ name: "دعم التجار والزبائن", icon: LifeBuoy, href: `/tickets${at}` },
        ...counting(tickets.views.open, "request", "في انتظار ردنا"),
        ...lateness(tickets.late, "تجاوزت موعدها", "كلها في موعدها"),
      },
    mayRead && {
      ...{
        name: "المخزن",
        icon: Warehouse,
        href: `/shipments?status=at_warehouse${branchId && `&atBranchId=${branchId}`}`,
      },
      ...counting(now.atWarehouse, "shipment", "في المخازن"),
      tone: "brand",
      note: "عرض شحنات المخزن",
    },
    can(me, "couriers.supervise") && {
      ...{ name: "التوزيع", icon: Route, href: `/dispatch${at}` },
      ...counting(now.outForDelivery, "shipment", "مع المندوبين"),
      ...{ tone: "brand", note: "افتح توزيع كل فرع" },
    },
    mayAudit &&
      nights?.[0] && {
        ...{ name: "التدقيق", icon: Eye, href: "/ledger-checks" },
        value: nights[0].failures === 0 ? "القيود متوازنة" : "خلل في القيود",
        ...lateness(nights[0].failures, "فحوص لم تنجح", "في فحص الليلة الماضية"),
      },
  ];
  return boards.filter((board) => !!board);
}
