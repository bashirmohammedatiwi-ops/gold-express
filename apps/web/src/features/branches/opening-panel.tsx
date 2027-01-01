"use client";

import { type Branch, blocking, can, counted } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button, Dialog, FormActions, ListState, Notice, Panel } from "@/components/ui";
import { api } from "@/lib/api";
import { branchNeedsQuery, useMe, useSave } from "@/lib/queries";
import { AreasDialog } from "./areas-dialog";
import { StartList } from "./start-list";

/** فرع لم يبدأ: ما ينقصه، وأين يُضاف كل منه، ثم زر بدايته حين يكتمل */
export function OpeningPanel({ branch, isHome }: { branch: Branch; isHome: boolean }) {
  const me = useMe();
  const query = useQuery(branchNeedsQuery(branch.id));
  const [open, setOpen] = useState<"areas" | "start">();
  const save = useSave((body: object) => api(`/branches/${branch.id}`, { method: "PATCH", body }));
  const close = () => {
    setOpen(undefined);
    save.reset();
  };
  const { data } = query;
  if (!data) {
    return (
      <Panel>
        <ListState query={query} empty={false} emptyText="" />
      </Panel>
    );
  }
  const left = blocking(data.missing).length;
  const writes = can(me, "branches.write");
  const canChoose = writes && can(me, "prices.write");
  const waiting = data.areasAtOpening.length;
  const mayStart = writes && left === 0;
  return (
    <StartList
      branch={branch}
      needs={data}
      isHome={isHome}
      fixOf={(need) =>
        // منطقة تُنقل إليه قبل أن يبدأ يتوقف التوصيل إليها، فتُختار هنا وتنتقل يومها
        need === "areas" &&
        canChoose && (
          <Button variant="secondary" onClick={() => setOpen("areas")}>
            اختر المناطق
          </Button>
        )
      }
    >
      {(waiting > 0 || mayStart) && (
        <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-4">
          {waiting > 0 && (
            <p className="me-auto text-sm">
              تنتقل إليه يوم يبدأ {counted(waiting, "area")}.
              {canChoose && (
                <Button variant="quiet" onClick={() => setOpen("areas")}>
                  غيّرها
                </Button>
              )}
            </p>
          )}
          {mayStart && (
            <Button variant="gold" onClick={() => setOpen("start")}>
              ابدأ العمل فيه
            </Button>
          )}
        </div>
      )}
      {open === "areas" && (
        <AreasDialog
          branchId={branch.id}
          governorate={branch.governorate}
          chosen={new Set(data.areasAtOpening)}
          save={save}
          onChoose={(chosen) => save.mutate({ areasAtOpening: [...chosen] }, { onSuccess: close })}
          onClose={close}
        />
      )}
      {open === "start" && (
        <Dialog title={`بداية ${branch.name}`} onClose={close}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              save.mutate({ stage: "working" }, { onSuccess: close });
            }}
            className="grid gap-4"
          >
            <Notice tone="neutral">
              تصله الشحنات وتخرج منه من الآن
              {waiting > 0 &&
                `، وتنتقل إليه ${counted(waiting, "area")} من الفروع التي توصل إليها اليوم`}
              . بعد أول شحنة لا يعود إلى «لم يبدأ».
            </Notice>
            <FormActions save={save} label="ابدأ العمل فيه" onCancel={close} />
          </form>
        </Dialog>
      )}
    </StartList>
  );
}
