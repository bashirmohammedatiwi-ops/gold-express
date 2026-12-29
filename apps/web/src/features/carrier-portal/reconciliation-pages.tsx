"use client";

import { type ReconcileRow, WORDS_TO_THEM } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { FileDiff } from "lucide-react";
import { useState } from "react";
import { RadioCards } from "@/components/radio-cards";
import {
  Button,
  Dialog,
  FormActions,
  fieldErrors,
  ListState,
  Panel,
  TextArea,
} from "@/components/ui";
import { CompareDialog } from "@/features/reconciliation/compare-dialog";
import { periodText, ReconciliationList } from "@/features/reconciliation/reconciliation-list";
import {
  ResultHeadline,
  ResultRows,
  Totals,
  useResultFilters,
} from "@/features/reconciliation/reconciliation-result";
import { type ReconcileSide, reconciliationOf } from "@/features/reconciliation/side";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatMoment } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { CarrierPage } from "./shell/page";

const SIDE: ReconcileSide = {
  words: WORDS_TO_THEM,
  screens: "/reconciliation",
  list: "carrier-app/reconciliations",
  one: (id) => `carrier-app/reconciliations/${id}`,
};

/** ما طُوبق بيننا، رفعوه هم أو رفعناه نحن */
export function OwnReconciliationsPage() {
  const [isAsking, setAsking] = useState(false);
  return (
    <CarrierPage
      title="المطابقة"
      description="كشفكم أمام ما عندنا، لأي أيام"
      download={{ name: "portal-reconciliations" }}
      actions={
        <Button variant="gold" onClick={() => setAsking(true)}>
          <FileDiff aria-hidden className="size-5" />
          طابق كشفاً
        </Button>
      }
    >
      <ReconciliationList side={SIDE} />
      {isAsking && <CompareDialog side={SIDE} onClose={() => setAsking(false)} />}
    </CarrierPage>
  );
}

export function OwnReconciliationPage({ id }: { id: number }) {
  const query = useQuery(reconciliationOf(SIDE, id));
  const { view, reason, q } = useResultFilters();
  const [answering, setAnswering] = useState<ReconcileRow>();
  const one = query.data;
  return (
    <CarrierPage
      title={one ? `مطابقة ${periodText(one)}` : "المطابقة"}
      description={
        one &&
        `${one.fileName ?? WORDS_TO_THEM.sources[one.source]}، ${one.byName}، ${formatMoment(one.at)}`
      }
      back={{ href: "/reconciliation", label: "رجوع إلى المطابقة" }}
      download={{ name: "portal-reconciliation", filters: { id, view, reason, search: q } }}
      header={one && <ResultHeadline one={one} side={SIDE} />}
    >
      {one ? (
        <>
          <ResultRows
            one={one}
            side={SIDE}
            action={(row) =>
              // ما حُسم لا جواب بعده
              row.step !== "ours" &&
              row.step !== "theirs" && (
                <Button
                  variant={row.step === "asked" ? "gold" : "secondary"}
                  aria-label={`أجب عن ${row.number}`}
                  onClick={() => setAnswering(row)}
                >
                  {row.step === "answered" ? "غيّر جوابكم" : "أجب"}
                </Button>
              )
            }
          />
          <Totals one={one} side={SIDE} />
        </>
      ) : (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
      {answering && <AnswerDialog row={answering} onClose={() => setAnswering(undefined)} />}
    </CarrierPage>
  );
}

function AnswerDialog({ row, onClose }: { row: ReconcileRow; onClose: () => void }) {
  const [answer, setAnswer] = useState<"agree" | "object">();
  const save = useSave((note: string | undefined) =>
    api(`/carrier-app/reconciliation-rows/${row.id}/answer`, {
      ...{ method: "POST", body: { agrees: answer === "agree", note } },
    }),
  );
  const errors = fieldErrors(save.error);
  const why = row.reasons[0] && WORDS_TO_THEM.why(row.reasons[0]);
  return (
    <Dialog
      title={`جوابكم عن ${row.number}`}
      {...((row.note ?? why) && { description: row.note ?? why })}
      onClose={onClose}
    >
      <form
        className="grid gap-4"
        onSubmit={(event) => save.mutate(formObject(event).note, { onSuccess: onClose })}
      >
        <RadioCards
          title="بعد أن راجعتموها"
          name="answer"
          options={[
            {
              ...{ value: "agree", label: "الصحيح عند ذهب اكسبرس" },
              about: "تصححون كشفكم، وينتهي الفرق",
            },
            {
              ...{ value: "object", label: "الصحيح عندنا نحن" },
              about: "اكتبوا ما عندكم، ونراجعه نحن",
            },
          ]}
          chosen={answer}
          onChoose={setAnswer}
          error={errors.agrees}
        />
        <TextArea
          label={answer === "object" ? "ماذا عندكم؟" : "ملاحظة"}
          name="note"
          required={answer === "object"}
          maxLength={400}
          error={errors.note}
        />
        <FormActions save={save} label="أرسل الجواب" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
