"use client";

import { usePathname } from "next/navigation";
import { type FrameProps, PageFrame } from "@/components/page-frame";
import { ScreenTools } from "@/components/screen-tools";
import { ButtonLink, NotAllowed, Panel } from "@/components/ui";
import { SAVE_SHORTCUTS } from "@/lib/shortcuts";
import { useMember } from "../queries";
import { OwnDownload, type OwnDownloadProps } from "./download";
import { portalHelpAt } from "./help";
import { closedAt } from "./nav";

/** شاشة من البوابة. ما ليس من عمل صاحبه يُقال له ذلك، ولا تُسأل عنه الشاشة */
export function PortalPage({
  download,
  ...frame
}: FrameProps & { download?: OwnDownloadProps | undefined }) {
  const tools = <ScreenTools help={portalHelpAt(usePathname())} shortcuts={SAVE_SHORTCUTS} />;
  return <PageFrame {...frame} tools={tools} end={download && <OwnDownload {...download} />} />;
}

/** حول شاشات البوابة كلها، فلا تنسى شاشة جديدة أن تسأل */
export function PortalScreenGate({ children }: { children: React.ReactNode }) {
  const closed = closedAt(useMember(), usePathname());
  if (!closed) return children;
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
