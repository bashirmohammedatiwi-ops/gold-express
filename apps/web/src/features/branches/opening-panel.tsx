"use client";

import { type Branch, type BranchNeed, blocking, can, counted } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  Badge,
  Button,
  ButtonLink,
  Dialog,
  FormActions,
  ListState,
  Notice,
  Panel,
  PanelTitle,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { branchNeedsQuery, useMe, useSave } from "@/lib/queries";
import { AreasDialog } from "./areas-dialog";
import { NeedList } from "./need-list";

/** فرع لم يبدأ: ما ينقصه، وأين يُضاف كل منه، ثم زر بدايته حين يكتمل */
export function OpeningPanel({ branch }: { branch: Branch }) {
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
  const fixOf = (need: BranchNeed) => {
    if (need === "areas")
      return (
        canChoose && (
          <Button variant="secondary" onClick={() => setOpen("areas")}>
            اختر المناطق
          </Button>
        )
      );
    const [isMine, href] = {
      routes: [writes, `/branches/routes?branchId=${branch.id}`],
      prices: [can(me, "prices.write"), "/settings/prices"],
      phone: [writes, `/branches/${branch.id}/edit`],
      emergency: [writes, `/branches/${branch.id}/edit`],
      staff: [can(me, "users.write"), `/users?branchId=${branch.id}`],
    }[isStaff(need) ? "staff" : need] as [boolean, string];
    return isMine && <ButtonLink href={href}>أضف</ButtonLink>;
  };
  return (
    <Panel waiting={left === 0}>
      <PanelTitle
        aside={
          <Badge tone={left > 0 ? "warn" : "good"}>
            {left > 0 ? `بقي ${formatNumber(left)}` : "جاهز"}
          </Badge>
        }
      >
        قبل أن يبدأ الفرع
      </PanelTitle>
      <NeedList
        isDone={(need) => !data.missing.includes(need)}
        detailOf={(need) =>
          need === "prices" && data.unpriced > 0
            ? `بلا سعر: ${counted(data.unpriced, "area")}`
            : undefined
        }
        fixOf={fixOf}
      />
      <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-4">
        {data.areasAtOpening.length > 0 && (
          <p className="me-auto text-sm">
            تنتقل إليه يوم يبدأ {counted(data.areasAtOpening.length, "area")}.
            {canChoose && (
              <Button variant="quiet" onClick={() => setOpen("areas")}>
                غيّرها
              </Button>
            )}
          </p>
        )}
        {writes && left === 0 && (
          <Button variant="gold" onClick={() => setOpen("start")}>
            ابدأ العمل فيه
          </Button>
        )}
      </div>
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
              {data.areasAtOpening.length > 0 &&
                `، وتنتقل إليه ${counted(data.areasAtOpening.length, "area")} من الفروع التي توصل إليها اليوم`}
              . بعد أول شحنة لا يعود إلى «لم يبدأ».
            </Notice>
            <FormActions save={save} label="ابدأ العمل فيه" onCancel={close} />
          </form>
        </Dialog>
      )}
    </Panel>
  );
}

const STAFF = ["manager", "store", "cashier", "courier"] as const;
const isStaff = (need: BranchNeed): need is (typeof STAFF)[number] =>
  STAFF.some((each) => each === need);
