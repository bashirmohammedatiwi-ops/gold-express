"use client";

import { CARRIER_USER_JOBS } from "@dahab/shared";
import { LogOut } from "lucide-react";
import { TabCount } from "@/components/phone-tabs";
import { ThemeToggle } from "@/components/theme-toggle";
import { IconTile, Panel, Row, Rows } from "@/components/ui";
import { SignOutButton } from "@/features/session/sign-out-button";
import { LOGOUT, useCarrierUser } from "../queries";
import { sectionsFor, useWaiting } from "./nav";
import { CarrierPage } from "./page";

/** كل الأقسام للهاتف، ومعها من دخل والخروج */
export function CarrierMorePage() {
  const me = useCarrierUser();
  const waiting = useWaiting();
  return (
    <CarrierPage
      narrow
      title="المزيد"
      description={`${me.fullName}، ${CARRIER_USER_JOBS[me.job].label} في ${me.carrierName}`}
    >
      <Panel>
        <Rows>
          {sectionsFor(me).map(({ href, label, icon }) => (
            <Row
              key={href}
              href={href}
              mark={
                <span className="relative">
                  <IconTile icon={icon} tone="brand" />
                  <TabCount count={waiting[href]} />
                </span>
              }
              title={label}
            />
          ))}
        </Rows>
      </Panel>
      <div className="flex items-center justify-between">
        <SignOutButton path={LOGOUT}>
          <LogOut aria-hidden className="size-5" />
          خروج
        </SignOutButton>
        <ThemeToggle className="grid size-11 place-items-center rounded-control text-link hover:bg-brand-tint" />
      </div>
    </CarrierPage>
  );
}
