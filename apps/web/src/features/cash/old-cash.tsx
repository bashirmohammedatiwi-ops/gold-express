"use client";

import type { OldCash } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button, Dialog, Dot, FormActions, Panel, PanelTitle, Row, Rows } from "@/components/ui";
import { api } from "@/lib/api";
import { oldCashQuery } from "@/lib/money-queries";
import { useMoneyReader } from "@/lib/money-reader";
import { useMe, useSave } from "@/lib/queries";

/** نقد القديم في درج وحده حتى يثبت النقل. لا يظهر شيء حين لا يبقى منه شيء */
export function OldCashPanel() {
  const reader = useMoneyReader();
  const { me } = reader;
  const query = useQuery(oldCashQuery(reader));
  const drawers = query.isSuccess ? query.data : [];
  const [chosen, setChosen] = useState<OldCash>();
  if (drawers.length === 0) return null;
  return (
    <Panel>
      <PanelTitle>نقد النظام القديم</PanelTitle>
      <Rows>
        {drawers.map((drawer) => (
          <Row
            key={drawer.ownerId}
            mark={<Dot tone="warn" />}
            title={drawer.ownerId === me.id ? "عندك في درج وحده" : drawer.ownerName}
            detail={
              drawer.canMerge
                ? "ثبت النقل، فيُضم إلى صندوقه قبل الجرد القادم"
                : "لا تخلطه بنقد الجديد. يُضم بعد أن ينتهي أول يوم للفرع"
            }
            aside={
              drawer.canMerge && (
                <Button variant="secondary" onClick={() => setChosen(drawer)}>
                  ضُمّه
                </Button>
              )
            }
          />
        ))}
      </Rows>
      {chosen && drawers.some((d) => d.ownerId === chosen.ownerId && d.canMerge) && (
        <MergeDialog drawer={chosen} onClose={() => setChosen(undefined)} />
      )}
    </Panel>
  );
}

function MergeDialog({ drawer, onClose }: { drawer: OldCash; onClose: () => void }) {
  const { id: expectedUserId } = useMe();
  const save = useSave(() =>
    api(`/old-cash/${drawer.ownerId}/merge`, { expectedUserId, method: "POST" }),
  );
  return (
    <Dialog
      title="ضم نقد القديم إلى الصندوق"
      description="ضعه مع نقد الصندوق الآن. الجرد القادم يعدّهما معاً"
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(undefined, { onSuccess: onClose });
        }}
      >
        <FormActions save={save} label="ضُمّه" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
