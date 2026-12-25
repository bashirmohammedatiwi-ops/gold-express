"use client";

import { ADVANCE_ACTIONS, type Advance, type AdvanceAction } from "@dahab/shared";
import { useState } from "react";
import { Button } from "@/components/ui";
import { AdvanceStepDialog } from "./advance-step-dialog";

/** ما ينتظره العمل الآن. التسديد يأتي وحده من الشحنات، فليس أول ما يُطلب */
const PRESSING: readonly AdvanceAction[] = ["approve", "pay"];

export function AdvanceDecisions({ item }: { item: Advance }) {
  const [asked, setAsked] = useState<AdvanceAction>();
  return (
    <>
      {item.actions.map((action) => (
        <Button
          key={action}
          size="main"
          variant={PRESSING.includes(action) ? "gold" : "secondary"}
          onClick={() => setAsked(action)}
        >
          {ADVANCE_ACTIONS[action]}
        </Button>
      ))}
      {asked && (
        <AdvanceStepDialog action={asked} item={item} onClose={() => setAsked(undefined)} />
      )}
    </>
  );
}
