"use client";

import { CARRIER_USER_JOBS } from "@dahab/shared";
import { Truck } from "lucide-react";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { type FrameProps, PageFrame } from "@/components/page-frame";
import { ScreenTools } from "@/components/screen-tools";
import { ButtonLink, NotAllowed, Panel } from "@/components/ui";
import { PlainDownload } from "@/features/downloads/plain-download";
import { CARRIER_FIRST_DAY } from "@/features/help/first-day";
import { PORTAL_SHORTCUTS, PortalBar } from "@/features/portal/shell/portal-bar";
import { queryString } from "@/lib/api";
import { downloadFile } from "@/lib/download";
import { useCarrierUser, useIsManager } from "../queries";
import { carrierHelpAt } from "./help";
import { closedAt, sectionsFor, useWaiting } from "./nav";

interface Download {
  /** بعد ‎/api/exports/‎ */
  name: string;
  /** فلاتر الشاشة نفسها، فيخرج في الملف ما يراه */
  filters?: Record<string, string | number | null | undefined>;
}
export const downloadOf = ({ name, filters = {} }: Download, format: string) =>
  downloadFile(`/exports/${name}${queryString({ ...filters, format })}`);

/** شاشة من بوابة الشركة، ومعها شرحها وتنزيلها. الملفات للمدير وحده */
export function CarrierPage({ download, ...frame }: FrameProps & { download?: Download }) {
  const { job } = useCarrierUser();
  const isManager = useIsManager();
  const pathname = usePathname();
  const tools = (
    <ScreenTools
      help={carrierHelpAt(pathname)}
      firstDay={pathname === "/" ? CARRIER_FIRST_DAY[job] : undefined}
      shortcuts={PORTAL_SHORTCUTS}
    />
  );
  return (
    <PageFrame
      {...frame}
      tools={tools}
      end={
        download &&
        isManager && (
          <PlainDownload
            description="كما في الشاشة وفلاترها، لكل الصفحات. يُكتب في الملف اسمك ووقته."
            save={(format) => downloadOf(download, format)}
          />
        )
      }
    />
  );
}

/** حول الشاشات كلها، فلا تنسى شاشة جديدة أن تسأل */
export function CarrierScreenGate({ children }: { children: ReactNode }) {
  const me = useCarrierUser();
  const closed = closedAt(me, usePathname());
  const waiting = useWaiting();
  if (!closed) {
    return (
      <div className="flex min-w-0 flex-col">
        <PortalBar
          job={CARRIER_USER_JOBS[me.job].label}
          icon={Truck}
          label="بوابة التوصيل"
          name={me.carrierName}
          sections={sectionsFor(me)}
          waiting={waiting}
        />
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    );
  }
  return (
    <PageFrame narrow title={closed.label} tools={null}>
      <Panel>
        <NotAllowed
          title="هذه الشاشة لمدير الشركة"
          detail="إذا احتجتها فاطلب من مديرك أن يغيّر عملك في «المستخدمون»."
        >
          <ButtonLink href="/">إلى الرئيسية</ButtonLink>
        </NotAllowed>
      </Panel>
    </PageFrame>
  );
}
