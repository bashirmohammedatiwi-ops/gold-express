"use client";

import type { ReactNode } from "react";
import { More, Panel, PanelTitle } from "@/components/ui";
import { useIsWide } from "@/lib/use-is-wide";

/**
 * ما يُرجع إليه أثناء العمل ولا يُقرر عليه. بجانب العمل على الشاشة العريضة، ومطوي داخله على غيرها.
 * children تأخذ المطوي لتضعه حيث تنتهي قراءتها.
 */
export function Beside({
  label,
  details,
  folds = false,
  children,
}: {
  label: string;
  details: ReactNode;
  /** المكان ضيق ولو كانت الشاشة عريضة، كعمل بجانب قائمته */
  folds?: boolean;
  children: (folded: ReactNode) => ReactNode;
}) {
  const isWide = useIsWide() && !folds;
  if (!isWide) return children(<More label={label}>{details}</More>);
  return (
    <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] items-start gap-4.5">
      <div className="flex min-w-0 flex-col gap-4.5">{children(null)}</div>
      <Panel className="bg-sand!">
        <PanelTitle>{label}</PanelTitle>
        <div className="flex flex-col gap-4 px-5 pb-5">{details}</div>
      </Panel>
    </div>
  );
}
