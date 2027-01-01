"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { asLeft } from "@/lib/last-list";

/** الرجوع إلى القائمة بفلاترها */
export const BackLink = ({ href, label }: { href: string; label: string }) => (
  <Link
    href={asLeft(href)}
    aria-label={label}
    className="grid size-11 shrink-0 place-items-center rounded-control bg-white/12 hover:bg-white/20"
  >
    <ArrowRight aria-hidden className="size-5" />
  </Link>
);
