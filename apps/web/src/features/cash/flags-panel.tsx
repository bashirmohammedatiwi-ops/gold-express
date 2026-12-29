"use client";

import type { BoxFlag } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { Button, Dot, FormError, LoadMore, Panel, PanelTitle, Row, Rows } from "@/components/ui";
import { api } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { boxFlagsQuery } from "@/lib/money-queries";
import { useSave } from "@/lib/queries";

/** حركات أشّر عليها المدير. مالها يبقى في الفرع حتى تُوضَّح، والباقي يُورَّد */
export function FlagsPanel({ branchId }: { branchId: number }) {
  const query = useInfiniteQuery(boxFlagsQuery({ branchId, open: "true" }));
  const [explaining, setExplaining] = useState<BoxFlag>();
  const clear = useSave((id: number) => api(`/box-flags/${id}/clear`, { method: "POST" }));
  const flags = query.data?.pages.flatMap((page) => page.items) ?? [];
  if (flags.length === 0) return null;
  return (
    <Panel>
      <PanelTitle>حركات تنتظر توضيحاً، ولا توقف التوريد</PanelTitle>
      <Rows>
        {flags.map((flag) => (
          <Row
            key={flag.id}
            mark={<Dot tone={flag.explanation ? "brand" : "return"} />}
            title={`${formatNumber(flag.amount)}، ${flag.reason}`}
            detail={
              flag.explanation
                ? `${flag.explainedByName}: ${flag.explanation}`
                : `أشّر عليها ${flag.flaggedByName}`
            }
            asideBelow
            aside={
              <span className="flex flex-wrap gap-2">
                {flag.canExplain && (
                  <Button variant="secondary" onClick={() => setExplaining(flag)}>
                    وضّحها
                  </Button>
                )}
                {flag.canClear && (
                  <Button
                    variant="secondary"
                    busy={clear.isPending && clear.variables === flag.id}
                    onClick={() => clear.mutate(flag.id)}
                  >
                    واضحة، أغلقها
                  </Button>
                )}
              </span>
            }
          />
        ))}
      </Rows>
      <FormError error={clear.error} />
      <LoadMore query={query} />
      {explaining && (
        <NoteDialog
          path={`/box-flags/${explaining.id}/explain`}
          title={`توضيح حركة ${formatNumber(explaining.amount)}`}
          description={explaining.reason}
          field="explanation"
          label="ماذا حدث؟"
          action="أرسل التوضيح"
          onClose={() => setExplaining(undefined)}
        />
      )}
    </Panel>
  );
}
