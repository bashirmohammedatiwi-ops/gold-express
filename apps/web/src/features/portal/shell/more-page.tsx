"use client";

import { JOBS } from "@dahab/shared";
import { CircleUserRound, FileSpreadsheet, LogOut } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { IconTile, Panel, Row, Rows } from "@/components/ui";
import { SignOutButton } from "@/features/session/sign-out-button";
import { formatNumber } from "@/lib/format";
import { useMember } from "../queries";
import { LOGOUT } from "./member-bar";
import { groupsFor, mayAddOrders, tabsFor } from "./nav";
import { PortalPage } from "./page";
import { useWaiting } from "./waiting";

/** للهاتف: ما ليس في الشريط السفلي تحته، والحساب والخروج */
export function MorePage() {
  const me = useMember();
  const waiting = useWaiting();
  const below = tabsFor(me);
  const groups = groupsFor(me)
    .map((sections) => sections.filter((section) => !below.includes(section)))
    .filter(({ length }) => length > 0);
  return (
    <PortalPage narrow title="المزيد">
      {groups.map((sections, index) => (
        <Panel key={sections[0]?.href}>
          <Rows>
            {sections.map(({ href, label, icon }) => (
              <Row
                key={href}
                href={href}
                mark={<IconTile icon={icon} tone="brand" />}
                title={label}
                aside={
                  waiting[href] ? (
                    <span className="rounded-pill bg-gold px-2 text-sm font-bold text-on-gold tabular-nums">
                      <span className="sr-only">ينتظرك </span>
                      {formatNumber(waiting[href])}
                    </span>
                  ) : undefined
                }
              />
            ))}
            {index === 0 && mayAddOrders(me) && (
              <Row
                href="/uploads"
                mark={<IconTile icon={FileSpreadsheet} tone="brand" />}
                title="طلبات من Excel"
              />
            )}
          </Rows>
        </Panel>
      ))}
      <Panel>
        <Rows>
          <Row
            href="/account"
            mark={<IconTile icon={CircleUserRound} tone="brand" />}
            title="حسابي"
            detail={`${me.fullName}، ${JOBS[me.job].label}`}
          />
        </Rows>
      </Panel>
      <div className="flex items-center justify-between">
        <SignOutButton path={LOGOUT}>
          <LogOut aria-hidden className="size-5" />
          خروج
        </SignOutButton>
        <ThemeToggle className="grid size-11 place-items-center rounded-control text-link hover:bg-brand-tint" />
      </div>
    </PortalPage>
  );
}
