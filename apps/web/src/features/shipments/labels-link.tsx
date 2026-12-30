"use client";

import { can, isShipmentNumber, LABELS_BY_NUMBER } from "@dahab/shared";
import { Printer } from "lucide-react";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui";
import { useMe } from "@/lib/queries";
import { LabelSizeSelect, useLabelPaper } from "./label-paper";

/** ملف الملصقات يبنيه السيرفر ويُفتح في نافذة منفصلة للطباعة */
export function LabelsLink({
  numbers,
  source = "labels",
  variant = "primary",
  onOpen,
  children,
}: {
  numbers: readonly string[];
  /** شحنات دخلت، أو قطع ليلة النقل قبل أن تدخل */
  source?: "labels" | "opening-labels";
  variant?: "primary" | "secondary" | "gold";
  onOpen?: () => void;
  children: ReactNode;
}) {
  const me = useMe();
  const paper = useLabelPaper();
  if (!can(me, source === "labels" ? "shipments.read" : "shipments.store")) return null;
  const selected = [...new Set(numbers)];
  if (!selected.length || selected.length > LABELS_BY_NUMBER || !selected.every(isShipmentNumber))
    return null;
  return (
    <div className="inline-flex min-w-0 max-w-full items-center gap-1">
      <ButtonLink
        className="min-w-0 shrink! text-center whitespace-normal! max-sm:px-2! max-sm:text-sm"
        variant={variant}
        href={`/api/${source}?numbers=${selected.join(",")}&paper=${paper}`}
        target="_blank"
        rel="noreferrer"
        prefetch={false}
        onClick={onOpen}
      >
        <Printer aria-hidden className="hidden size-4 shrink-0 sm:block" />
        {children}
      </ButtonLink>
      <LabelSizeSelect paper={paper} />
    </div>
  );
}
