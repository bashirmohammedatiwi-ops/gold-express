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
  branches: ["/branches", "متابعة الفروع", Building2],
  work: ["/dispatch", "توزيع الشحنات", Route],
  store: ["/store", "مسح الطرود", ScanBarcode],
  closing: ["/closing", "عودة المندوبين", ClipboardCheck],
  cases: ["/cases", "متابعة القضايا", ShieldAlert],
  follow: ["/follow-ups", "توزيع المهام", Headset],
  trips: ["/trips", "تتبّع الرحلات", Truck],
  users: ["/users", "فريق العمل", Users],
  boxes: ["/remit", "توريد الفروع", ArrowRightLeft],
  ledger: ["/ledger-checks", "فحص القيود", FileSearch],
  balance: ["/money", "مواقع النقد", Wallet],
  orders: ["/shipments", "بحث الشحنات", PackageSearch],
  map: ["/reports/map", "خريطة العمل", Waypoints],
  reports: ["/reports", "عرض التقارير", ChartColumn],
} as const;

function priorities(me: Me["user"]): (keyof typeof tasks)[] {
  if (worksInAccounts(me)) return ["boxes", "ledger", "balance", "reports"];
  if (onlyReads(me)) return ["map", "orders", "reports"];
  if (me.scope === "branch") return ["work", "store", "closing", "cases", "orders", "reports"];
  return ["branches", "trips", "follow", "cases", "users", "orders", "reports"];
}

/** نستعمل الشاشات التي أتاحتها القائمة نفسها، ولا نطلب بيانات عند عرض الاختصار. */
export function HomeShortcuts({ branchOnly = false }: { branchOnly?: boolean }) {
  const me = useMe();
  const sections = useSections();
  const path = usePathname();
  if (path !== "/" || (branchOnly && me.scope !== "branch")) return null;
  const allowed = new Set(
    sections.flatMap(({ href, screens }) => [href, ...screens.map((screen) => screen.href)]),
  );
  const links = priorities(me)
    .map((key) => tasks[key])
    .filter(([href]) => allowed.has(href))
    .slice(0, 4);
  if (!links.length) return null;
  return (
    <nav aria-label="اختصارات العمل" className={branchOnly ? "px-5 pb-4" : "card p-4"}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 text-sm">
        <span className="font-bold">اختصارات العمل</span>
        <span className="text-muted">{me.roleLabel}</span>
      </div>
      <div className={branchOnly ? "grid grid-cols-2 gap-2" : "grid grid-cols-2 gap-2 md:flex"}>
        {links.map(([href, label, Icon]) => (
          <Link
            key={href}
            href={href}
            prefetch={false}
            className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-control bg-sand px-2 py-2 text-center text-sm font-bold text-link hover:bg-brand-tint"
          >
            <Icon aria-hidden className="size-4 shrink-0" />
            {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
