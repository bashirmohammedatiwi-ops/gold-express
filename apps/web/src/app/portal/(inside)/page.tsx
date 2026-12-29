"use client";

import { useMember } from "@/features/portal/queries";
import { PortalPage } from "@/features/portal/shell/page";

export default function HomePage() {
  return <PortalPage title={useMember().merchantName}>…</PortalPage>;
}
