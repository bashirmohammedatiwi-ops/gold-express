"use client";

import { can, isShipmentNumber, LABELS_BY_NUMBER } from "@dahab/shared";
import { Printer } from "lucide-react";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui";
import { useMe } from "@/lib/queries";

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
  if (!can(me, source === "labels" ? "shipments.read" : "shipments.store")) return null;
  const selected = [...new Set(numbers)];
  if (!selected.length || selected.length > LABELS_BY_NUMBER || !selected.every(isShipmentNumber))
    return null;
  return (
    <ButtonLink
      variant={variant}
      href={`/api/${source}?numbers=${selected.join(",")}`}
      target="_blank"
      rel="noreferrer"
      prefetch={false}
      onClick={onOpen}
    >
      <Printer aria-hidden className="size-4" />
      {children}
    </ButtonLink>
  );
}
