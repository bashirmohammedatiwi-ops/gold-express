"use client";

import { ADVANCE_ACTIONS, type Advance, type AdvanceAction } from "@dahab/shared";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui";
import { AdvanceStepDialog } from "./advance-step-dialog";

/** ما ينتظره العمل الآن. التسديد يأتي وحده من الشحنات، فليس أول ما يُطلب */
const PRESSING: readonly AdvanceAction[] = ["approve", "pay"];

/** نادر ويُسقط مالاً، فلا يقف بجانب ما يُفعل كل يوم */
const RARE: AdvanceAction = "write_off";

interface Decisions {
  main: ReactNode;
  more: ReactNode;
  dialog: ReactNode;
}

export function useAdvanceDecisions(item: Advance): Decisions {
  const [asked, setAsked] = useState<AdvanceAction>();
  const button = (action: AdvanceAction, size: "main" | "normal") => (
    <Button
      key={action}
      size={size}
      variant={PRESSING.includes(action) ? "gold" : "secondary"}
      onClick={() => setAsked(action)}
    >
      {ADVANCE_ACTIONS[action]}
    </Button>
  );
  const usual = item.actions.filter((action) => action !== RARE);
  return {
    main: usual.length > 0 && usual.map((action) => button(action, "main")),
    more: item.actions.includes(RARE) && button(RARE, "normal"),
    dialog: asked && (
      <AdvanceStepDialog action={asked} item={item} onClose={() => setAsked(undefined)} />
    ),
  };
}
