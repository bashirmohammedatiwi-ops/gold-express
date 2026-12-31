"use client";

import type { BoxCheck, CountInput } from "@dahab/shared";
import { type ReactNode, useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { Button, Lines, WorkPanel } from "@/components/ui";
import { api } from "@/lib/api";
import { formatMoment, formatNumber } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";
import { CountLines, Difference } from "./difference";
import { HandoverDialog } from "./handover-dialog";
import { CountPanel } from "./note-counter";
import { UndoCount } from "./undo-count";

type Work = "count" | "accept" | "handover";

/** صندوق المستخدم نفسه: يجرده آخر اليوم، أو يسلّمه لزميل */
export function OwnBox({ open, last }: { open: BoxCheck | undefined; last: BoxCheck | undefined }) {
  const { id: expectedUserId } = useMe();
  const [work, setWork] = useState<Work>();
  const stop = () => setWork(undefined);
  const count = useSave((input: CountInput) =>
    api<BoxCheck>("/box-checks", { expectedUserId, method: "POST", body: input }),
  );
  if (work === "count") {
    return (
      <CountPanel
        save={{ ...count, mutate: (input) => count.mutate(input, { onSuccess: stop }) }}
        onCancel={stop}
      >
        <Said title="عدّ كل ما في صندوقك">ما في الدفتر يظهر بعد عدّك.</Said>
      </CountPanel>
    );
  }
  const shown = open ?? last;
  return (
    <WorkPanel
      actions={
        <>
          <Button
            size="main"
            variant={open ? "secondary" : "gold"}
            onClick={() => setWork("count")}
          >
            {open ? "عدّ مرة ثانية" : "اجرد صندوقي"}
          </Button>
          {open?.waitsFor === "owner" && (
            <Button size="main" variant="gold" onClick={() => setWork("accept")}>
              ثبّت الفرق
            </Button>
          )}
          {!open && (
            <Button size="main" variant="secondary" onClick={() => setWork("handover")}>
              سلّمه لزميل
            </Button>
          )}
        </>
      }
    >
      {shown ? (
        <Result check={shown} />
      ) : (
        <Said title="لم تجرد صندوقك بعد">اجرده آخر اليوم، قبل أن ينهي المدير يوم الفرع.</Said>
      )}
      {work === "accept" && open && (
        <NoteDialog
          expectedUserId={expectedUserId}
          path={`/box-checks/${open.id}/accept`}
          title="تثبيت الفرق"
          description="تُفتح به قضية باسمك، ويقررها المدير"
          label="ماذا تعرف عنه؟"
          action="ثبّته"
          onClose={stop}
        />
      )}
      {work === "handover" && <HandoverDialog onClose={stop} />}
    </WorkPanel>
  );
}

const Said = ({ title, children }: { title: string; children: ReactNode }) => (
  <p>
    <b className="block text-lg">{title}</b>
    <span className="text-muted">{children}</span>
  </p>
);

function Result({ check }: { check: BoxCheck }) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <b className="text-lg">آخر جرد، {formatMoment(check.checkedAt)}</b>
        {check.undo === "now" && <UndoCount key={check.id} check={check} />}
      </div>
      {/* قائمتان متلاصقتان، بينهما خط واحد */}
      <div className="*:last:border-t-0">
        <CountLines counts={check.counts} />
        <Lines items={[["في الدفتر وقتها", formatNumber(check.expected)]]} />
      </div>
      <Difference
        amount={check.difference}
        note={check.caseId === null ? undefined : `فُتحت به القضية ${check.caseId}`}
      />
    </>
  );
}
