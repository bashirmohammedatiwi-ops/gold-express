"use client";

import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, CircleCheck } from "lucide-react";
import Link from "next/link";
import { ListState, PageHeader, Panel } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { overviewQuery, useMe } from "@/lib/queries";

export default function HomePage() {
  const me = useMe();
  const query = useQuery(overviewQuery);
  const { data } = query;
  const place = me.branchName ?? me.regionName ?? "الشركة كلها";
  const seesUsers = can(me.role, "users.read");

  const todo = data
    ? [
        ...data.branchesWithoutManager.map((branch) => ({
          key: `branch-${branch.id}`,
          text: `${branch.name} بلا مدير`,
          detail: "أضف مديراً حتى يدير موظفيه بنفسه",
          href: `/users?branchId=${branch.id}`,
        })),
        ...(data.usersWithoutMfa > 0
          ? [
              {
                key: "mfa",
                text: `حسابات حساسة بلا تحقق بخطوتين: ${formatNumber(data.usersWithoutMfa)}`,
                detail: "النظام يطلبه منهم تلقائياً عند أول دخول",
                href: "/users",
              },
            ]
          : []),
        ...(data.usersNeverSignedIn > 0
          ? [
              {
                key: "never",
                text: `حسابات لم تدخل النظام بعد: ${formatNumber(data.usersNeverSignedIn)}`,
                detail: "تأكد أن أصحابها استلموا كلمة السر المؤقتة",
                href: "/users",
              },
            ]
          : []),
      ]
    : [];

  return (
    <>
      <PageHeader title={`أهلاً ${me.fullName.split(" ")[0]}`} description={place} />
      {!data ? (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      ) : (
        <div className="flex flex-col gap-6">
          <dl className="grid divide-line rounded-xl border border-line bg-white max-sm:divide-y sm:grid-cols-3 sm:divide-x">
            {[
              ["الفروع العاملة", data.activeBranches],
              ["الحسابات الفعالة", data.activeUsers],
              ["المندوبون والسواق", data.activeCouriers],
            ].map(([label, value]) => (
              <div key={label} className="px-6 py-5">
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="mt-1 text-3xl font-bold tabular-nums">
                  {formatNumber(Number(value))}
                </dd>
              </div>
            ))}
          </dl>
          {seesUsers && (
            <Panel>
              <h2 className="border-b border-line px-5 py-4 font-bold">يحتاج انتباهك</h2>
              {todo.length === 0 ? (
                <p className="flex items-center gap-2 px-5 py-8 text-sm text-good">
                  <CircleCheck aria-hidden className="size-5" />
                  كل شي مرتب، ماكو شي معلّق.
                </p>
              ) : (
                <ul className="divide-y divide-line">
                  {todo.map((item) => (
                    <li key={item.key}>
                      <Link
                        href={item.href}
                        className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-page"
                      >
                        <span>
                          <span className="block text-sm font-medium">{item.text}</span>
                          <span className="block text-xs text-muted">{item.detail}</span>
                        </span>
                        <ChevronLeft aria-hidden className="size-4 shrink-0 text-muted" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
        </div>
      )}
    </>
  );
}
