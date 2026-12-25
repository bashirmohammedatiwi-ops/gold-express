"use client";

import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { use } from "react";
import { ButtonLink, ListState } from "@/components/ui";
import { ScanScreen } from "@/features/scan/scan-screen";
import { scanSessionQuery } from "@/lib/work-queries";

const HOME = "/store";
/** رابط داخل النظام فقط */
const inside = (path: string | null): string =>
  path?.startsWith("/") && !path.startsWith("//") ? path : HOME;

export default function ScanPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number(use(params).id);
  const back = inside(useSearchParams().get("back"));
  // العدد يأتي مع كل مسحة، فلا تُعاد قراءة العمل أثناءه
  const query = useQuery({ ...scanSessionQuery(id), staleTime: 0, refetchOnWindowFocus: false });
  const { data: session } = query;
  if (!session || session.closedAt) {
    return (
      <main className="grid min-h-dvh place-content-center gap-4 text-center">
        <ListState query={query} empty={!!session} emptyText="أُنهي هذا المسح." />
        <ButtonLink href={back}>رجوع</ButtonLink>
      </main>
    );
  }
  return <ScanScreen session={session} back={back} />;
}
