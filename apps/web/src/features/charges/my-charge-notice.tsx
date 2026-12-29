"use client";

import type { Charge } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { formatDeadline } from "@/lib/format";
import { myChargesQuery } from "@/lib/work-queries";

/** ما ينتظر هذا الموظف نفسه: رد أو اعتراض أو موافقة. فوق كل شاشاته، لأن مهلته تمشي */
export function MyChargeNotice() {
  const pathname = usePathname();
  const waiting = useQuery(myChargesQuery).data?.find(({ steps }) => steps.length > 0);
  if (!waiting || pathname === `/charges/${waiting.id}`) return null;
  return (
    <Link
      href={`/charges/${waiting.id}`}
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-gold-wash px-4 py-2.5 text-gold-text lg:px-7"
    >
      <span className="font-semibold">{WORDS[waiting.stage] ?? "خصم مقترح عليك"}</span>
      <span className="underline underline-offset-4">
        {waiting.dueAt ? `افتحه، ${formatDeadline(waiting.dueAt)}` : "افتحه"}
      </span>
    </Link>
  );
}

const WORDS: Partial<Record<Charge["stage"], string>> = {
  reply: "نُسبت إليك خسارة، ولك أن ترد قبل أي قرار",
  decision: "نُسبت إليك خسارة، والقرار لم يصدر بعد",
  objection: "صدر قرار يخصك. وافق عليه أو اعترض",
  consent: "قرار نهائي ينتظر موافقتك",
};
