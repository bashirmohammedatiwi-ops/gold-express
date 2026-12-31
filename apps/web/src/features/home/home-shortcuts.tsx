"use client";

import { type Me, onlyReads } from "@dahab/shared";
import {
  ArrowRightLeft,
  Building2,
  ChartColumn,
  ClipboardCheck,
  FileSearch,
  Headset,
  PackageSearch,
  Route,
  ScanBarcode,
  ShieldAlert,
  Truck,
  Users,
  Wallet,
  Waypoints,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { worksInAccounts } from "@/lib/nav";
import { useMe } from "@/lib/queries";
import { useSections } from "@/lib/use-sections";

const tasks = {
  branches: ["/branches", Building2],
  work: ["/dispatch", Route],
  store: ["/store", ScanBarcode],
  closing: ["/closing", ClipboardCheck],
  cases: ["/cases", ShieldAlert],
  follow: ["/follow-ups", Headset],
  trips: ["/trips", Truck],
  users: ["/users", Users],
  boxes: ["/remit", ArrowRightLeft],
  ledger: ["/ledger-checks", FileSearch],
  balance: ["/money", Wallet],
  orders: ["/shipments", PackageSearch],
  map: ["/reports/map", Waypoints],
  reports: ["/reports", ChartColumn],
} as const;

function priorities(me: Me["user"]): (keyof typeof tasks)[] {
  if (worksInAccounts(me)) return ["boxes", "ledger", "balance", "reports"];
  if (onlyReads(me)) return ["map", "orders", "reports"];
  if (me.scope === "branch") return ["work", "store", "closing", "cases", "orders", "reports"];
  return ["branches", "trips", "follow", "cases", "users", "orders", "reports"];
}

/** نستعمل الشاشات التي أتاحتها القائمة نفسها وبأسمائها فيها، ولا نطلب بيانات عند عرض الاختصار. */
export function HomeShortcuts({ branchOnly = false }: { branchOnly?: boolean }) {
  const me = useMe();
  const sections = useSections();
  const path = usePathname();
  if (path !== "/" || (branchOnly && me.scope !== "branch")) return null;
  // اسم الشاشة قبل اسم قسمها: القسم يفتح أول شاشاته
  const labels = new Map(
    sections.flatMap(({ href, label, screens }) => [
      [href, label] as const,
      ...screens.map((screen) => [screen.href, screen.label] as const),
    ]),
  );
  const links = priorities(me)
    .map((key) => tasks[key])
    .filter(([href]) => labels.has(href))
    .slice(0, 4);
  if (!links.length) return null;
  return (
    <nav
      aria-label="اختصارات العمل"
      className={branchOnly ? "border-t border-line px-5 py-4" : "card p-4"}
    >
      <p className="mb-2 text-sm font-bold">اختصارات العمل</p>
      <div className={branchOnly ? "grid grid-cols-2 gap-2" : "grid grid-cols-2 gap-2 md:flex"}>
        {links.map(([href, Icon]) => (
          <Link
            key={href}
            href={href}
            prefetch={false}
            className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-control bg-sand px-2 py-2 text-center text-sm font-bold text-link hover:bg-brand-tint"
          >
            <Icon aria-hidden className="size-4 shrink-0" />
            {labels.get(href)}
          </Link>
        ))}
      </div>
    </nav>
  );
}
