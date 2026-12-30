"use client";

import type { OptionalModule } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { BranchField } from "@/components/choices";
import {
  Badge,
  Button,
  CheckLine,
  Dialog,
  FormActions,
  FormError,
  Notice,
  Panel,
  PanelTitle,
  Row,
  Rows,
} from "@/components/ui";
import { api } from "@/lib/api";
import { numberOrNull } from "@/lib/form";
import { branchesQuery, useSave } from "@/lib/queries";

type Switch = OptionalModule["switches"][number];

const useSwitch = (name: string) =>
  useSave((body: Switch & { isReady?: boolean }) =>
    api(`/modules/${name}/switch`, { method: "PUT", body }),
  );

/** الإطفاء بضغطة، والتشغيل بعد قراءة ما يسبقه */
export function ModulePanel({ module }: { module: OptionalModule }) {
  const { name, label, about, before, switches } = module;
  const { data: branches = [] } = useQuery(branchesQuery);
  const [opening, setOpening] = useState<"company" | "branch" | number>();
  const change = useSwitch(name);
  const isOn = switches.some(({ branchId, enabled }) => branchId === null && enabled);
  const different = switches.filter(
    ({ branchId, enabled }) => branchId !== null && enabled !== isOn,
  );
  const turnOff = (branchId: number | null) => change.mutate({ branchId, enabled: false });
  return (
    <Panel>
      <PanelTitle
        aside={
          <Badge tone={isOn ? "good" : "neutral"}>
            {isOn ? "يعمل في الشركة كلها" : "مطفأ في الشركة"}
          </Badge>
        }
      >
        {label}
      </PanelTitle>
      <div className="grid gap-3 p-5">
        <p>{about}</p>
        {!isOn && <p className="text-muted">قبل تشغيله: {before}</p>}
        <div className="flex flex-wrap gap-2.5">
          {isOn ? (
            <Button variant="danger" busy={change.isPending} onClick={() => turnOff(null)}>
              أطفئه في الشركة
            </Button>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setOpening("branch")}>
                جرّبه في فرع
              </Button>
              <Button variant="quiet" onClick={() => setOpening("company")}>
                شغّله للشركة كلها
              </Button>
            </>
          )}
        </div>
        <FormError error={change.error} />
      </div>
      {different.length > 0 && (
        <Rows>
          {different.map(({ branchId, enabled }) => (
            <Row
              key={branchId}
              title={branches.find(({ id }) => id === branchId)?.name}
              detail={enabled ? "يعمل فيه وحده" : "مطفأ فيه"}
              aside={
                <Button
                  variant="quiet"
                  busy={change.isPending}
                  onClick={() => (enabled ? turnOff(branchId) : setOpening(branchId ?? "company"))}
                >
                  {enabled ? "أطفئه" : "شغّله"}
                </Button>
              }
            />
          ))}
        </Rows>
      )}
      {opening && (
        <TurnOnDialog module={module} at={opening} onClose={() => setOpening(undefined)} />
      )}
    </Panel>
  );
}

function TurnOnDialog({
  module: { name, label, before },
  at,
  onClose,
}: {
  module: OptionalModule;
  /** رقم الفرع الذي أُطفئ فيه وحده، فلا يُختار */
  at: "company" | "branch" | number;
  onClose: () => void;
}) {
  const [branchId, setBranch] = useState(typeof at === "number" ? String(at) : "");
  const [isReady, setReady] = useState(false);
  const save = useSwitch(name);
  return (
    <Dialog
      title={at === "company" ? "تشغيله للشركة كلها" : "تشغيله في فرع"}
      description={label}
      onClose={onClose}
    >
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(
            { branchId: numberOrNull(branchId), enabled: true, isReady },
            { onSuccess: onClose },
          );
        }}
      >
        {at === "branch" && (
          <BranchField
            label="الفرع"
            required
            value={branchId}
            onChange={(event) => setBranch(event.target.value)}
          />
        )}
        <Notice tone="warn">قبل تشغيله: {before}</Notice>
        <CheckLine checked={isReady} onChange={setReady}>
          تم كل ما سبق
        </CheckLine>
        {isReady && <FormActions save={save} label="شغّله" onCancel={onClose} />}
      </form>
    </Dialog>
  );
}
