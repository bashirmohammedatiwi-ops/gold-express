import { Printer } from "lucide-react";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui";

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
  return (
    <ButtonLink
      variant={variant}
      href={`/api/${source}?numbers=${numbers.join(",")}`}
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
