"use client";

import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ListState, Panel } from "@/components/ui";
import { ReasonDialog } from "@/features/reasons/reason-dialog";
import { ReasonsPanel, type ReasonTarget } from "@/features/reasons/reasons-panel";
import { reasonsQuery, useMe } from "@/lib/queries";

/** ما يختار منه المندوب إذا لم يسلّم، وما يحدث بعده وحده */
export default function ReasonsPage() {
  const canWrite = can(useMe(), "work_rules.write");
  const query = useQuery(reasonsQuery);
  const [open, setOpen] = useState<ReasonTarget>();
  const { data: reasons } = query;
  if (!reasons) {
    return (
      <Panel>
        <ListState query={query} empty={false} emptyText="" />
      </Panel>
    );
  }
  const part = { reasons, canWrite, onOpen: setOpen };
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[1.5fr_1fr]">
      <ReasonsPanel kind="failure" {...part} />
      <ReasonsPanel kind="postpone" {...part} />
      {open && <ReasonDialog target={open} onClose={() => setOpen(undefined)} />}
    </div>
  );
}
