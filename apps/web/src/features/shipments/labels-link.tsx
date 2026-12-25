import { Printer } from "lucide-react";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui";

/** صفحة الملصقات يبنيها السيرفر وتُفتح في نافذة منفصلة للطباعة */
export function LabelsLink({
  numbers,
  variant = "primary",
  children,
}: {
  numbers: readonly string[];
  variant?: "primary" | "gold";
  children: ReactNode;
}) {
  return (
    <ButtonLink
      variant={variant}
      href={`/api/labels?numbers=${numbers.join(",")}`}
      target="_blank"
      rel="noreferrer"
      prefetch={false}
    >
      <Printer aria-hidden className="size-4" />
      {children}
    </ButtonLink>
  );
}
