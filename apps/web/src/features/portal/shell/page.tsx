"use client";

import { JOBS } from "@dahab/shared";
import { FileSpreadsheet, Handshake, Plus, Store } from "lucide-react";
import { usePathname } from "next/navigation";
import { type FrameProps, PageFrame } from "@/components/page-frame";
import { ScreenTools } from "@/components/screen-tools";
import { ButtonLink, NotAllowed, Panel } from "@/components/ui";
import { MEMBER_FIRST_DAY } from "@/features/help/first-day";
import { useMember } from "../queries";
import { OwnDownload, type OwnDownloadProps } from "./download";
import { portalHelpAt } from "./help";
import { closedAt, mayAddOrders, NEW_ORDER, sectionsFor } from "./nav";
import { PORTAL_SHORTCUTS, PortalBar } from "./portal-bar";
import { useWaiting } from "./waiting";

/** شاشة من البوابة. ما ليس من عمل صاحبه يُقال له ذلك، ولا تُسأل عنه الشاشة */
export function PortalPage({
  download,
  ...frame
}: FrameProps & { download?: OwnDownloadProps | undefined }) {
  const pathname = usePathname();
  const { job, isPartner } = useMember();
  const firstDay = MEMBER_FIRST_DAY[isPartner && job === "owner" ? "partner" : job];
  const tools = (
    <ScreenTools
      help={portalHelpAt(pathname)}
      firstDay={pathname === "/" ? firstDay : undefined}
      shortcuts={PORTAL_SHORTCUTS}
    />
  );
  return <PageFrame {...frame} tools={tools} end={download && <OwnDownload {...download} />} />;
}

/** حول شاشات البوابة كلها، فلا تنسى شاشة جديدة أن تسأل */
export function PortalScreenGate({ children }: { children: React.ReactNode }) {
  const me = useMember();
  const closed = closedAt(me, usePathname());
  const waiting = useWaiting();
  if (!closed) {
    const add = mayAddOrders(me)
      ? [
          { href: NEW_ORDER, label: "طلب جديد", icon: Plus },
          { href: "/uploads", label: "طلبات من Excel", icon: FileSpreadsheet },
        ]
      : [];
    return (
      <div className="flex min-w-0 flex-col">
        <PortalBar
          job={JOBS[me.job].label}
          icon={me.isPartner ? Handshake : Store}
          label={me.isPartner ? "بوابة الشريك" : "بوابة التاجر"}
          name={me.merchantName}
          sections={[...add, ...sectionsFor(me)]}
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
          title="هذه الشاشة ليست من عملك"
          detail="إذا احتجتها فاطلبها من صاحب الحساب، وهو يفتحها لك من «الفريق»."
        >
          <ButtonLink href="/">إلى الرئيسية</ButtonLink>
        </NotAllowed>
      </Panel>
    </PageFrame>
  );
}
