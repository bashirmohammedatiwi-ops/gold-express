"use client";

import {
  type CarrierFile,
  isReconciled,
  OUR_STEPS,
  OUR_WORDS,
  RECONCILE_REASONS,
  type ReconcileRow,
  type ReconcileStep,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { FileDiff, RefreshCw } from "lucide-react";
import { useState } from "react";
import { Page } from "@/components/page";
import { RadioCards } from "@/components/radio-cards";
import {
  Button,
  ButtonLink,
  Dialog,
  FormActions,
  FormError,
  fieldErrors,
  ListState,
  NotAllowed,
  Notice,
  Panel,
  TextArea,
} from "@/components/ui";
import { DownloadButton } from "@/features/downloads/download-button";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatMoment } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { CompareDialog } from "../reconciliation/compare-dialog";
import { type AskedPeriod, PeriodFields, thisMonth } from "../reconciliation/period-fields";
import { periodText, ReconciliationList } from "../reconciliation/reconciliation-list";
import {
  ResultHeadline,
  ResultRows,
  Totals,
  useResultFilters,
} from "../reconciliation/reconciliation-result";
import { type ReconcileSide, reconciliationOf } from "../reconciliation/side";
import { backToFile } from "./with-carrier";

const sideOf = (id: number): ReconcileSide => ({
  words: OUR_WORDS,
  screens: `/carriers/${id}/reconciliation`,
  list: `carriers/${id}/reconciliations`,
  one: (reconciliationId) => `carrier-reconciliations/${reconciliationId}`,
  advice: (reason) => RECONCILE_REASONS[reason][1],
});

const ForOffice = ({ carrier }: { carrier: CarrierFile }) => (
  <Page title="المطابقة" back={backToFile(carrier)}>
    <Panel>
      <NotAllowed title="حساب الشركات للإدارة العامة" />
    </Panel>
  </Page>
);

/** ما طُوبق مع الشركة من قبل، ومنها تبدأ مطابقة جديدة */
export function CarrierReconciliations({ carrier }: { carrier: CarrierFile }) {
  const { id, name, money, can: may, link } = carrier;
  const [isAsking, setAsking] = useState(false);
  const side = sideOf(id);
  if (!money) return <ForOffice carrier={carrier} />;
  return (
    <Page
      title={`مطابقة ${name}`}
      description="كشفها أمام ما عندنا، لأي أيام"
      back={backToFile(carrier)}
      download={{ name: "carrier-reconciliations", filters: { id } }}
      actions={
        <>
          <OurStatement id={id} />
          {may.reconcile && (
            <Button variant="gold" onClick={() => setAsking(true)}>
              <FileDiff aria-hidden className="size-5" />
              طابق كشفاً
            </Button>
          )}
        </>
      }
    >
      <ReconciliationList side={side} />
      {isAsking && (
        <CompareDialog side={side} hasSystem={link === "api"} onClose={() => setAsking(false)} />
      )}
    </Page>
  );
}

/** كشفنا نحن لأيام يختارها، بالأعمدة التي نقرؤها. يُرسل إلى الشركة فتصححه */
function OurStatement({ id }: { id: number }) {
  const [period, setPeriod] = useState<AskedPeriod>();
  return (
    <>
      <Button variant="secondary" onClick={() => setPeriod(thisMonth())}>
        كشفنا لها
      </Button>
      {period && (
        <Dialog
          title="كشفنا لهذه الشركة"
          description="ما عندنا من شحناتها ومبالغها وأجورها. ما تصححه فيه يُرفع هنا كما هو."
          onClose={() => setPeriod(undefined)}
        >
          <div className="grid gap-4">
            <PeriodFields
              period={period}
              words={OUR_WORDS}
              errors={{}}
              onChange={(change) => setPeriod({ ...period, ...change })}
            />
            <DownloadButton
              name="carrier-statement"
              filters={{ id, ...period }}
              label="نزّل الكشف"
            />
          </div>
        </Dialog>
      )}
    </>
  );
}

/** مطابقة واحدة: كم فرقاً بقي، ولماذا كل فرق، وما نفعله به */
export function CarrierReconciliation({ carrier, id }: { carrier: CarrierFile; id: number }) {
  const side = sideOf(carrier.id);
  const query = useQuery({ ...reconciliationOf(side, id), enabled: carrier.money !== null });
  const { view, reason, q } = useResultFilters();
  const again = useSave(() => api(`/carrier-reconciliations/${id}/again`, { method: "POST" }));
  const [following, setFollowing] = useState<ReconcileRow>();
  const [holding, setHolding] = useState<ReconcileRow>();
  const one = query.data;
  if (!carrier.money) return <ForOffice carrier={carrier} />;
  return (
    <Page
      title={one ? `مطابقة ${periodText(one)}` : "المطابقة"}
      description={
        one && (
          <>
            {carrier.name}، {one.fileName ?? side.words.sources[one.source]}، {one.byName}{" "}
            {formatMoment(one.at)}
          </>
        )
      }
      back={{ href: side.screens, label: `رجوع إلى مطابقات ${carrier.name}` }}
      download={{ name: "carrier-reconciliation", filters: { id, view, reason, search: q } }}
      actions={
        one?.can.follow && (
          <Button
            variant="secondary"
            busy={again.isPending}
            onClick={() => again.mutate(undefined)}
          >
            <RefreshCw aria-hidden className="size-4.5" />
            طابق من جديد
          </Button>
        )
      }
      header={one && <ResultHeadline one={one} side={side} />}
    >
      <FormError error={again.error} />
      {one ? (
        <>
          <ResultRows
            one={one}
            side={side}
            action={(row) =>
              one.can.follow && (
                <span className="inline-flex flex-wrap justify-end gap-1">
                  {row.canHold && (
                    <Button
                      variant="quiet"
                      aria-label={`أوقف مبلغ ${row.number}`}
                      onClick={() => setHolding(row)}
                    >
                      أوقف مبلغها
                    </Button>
                  )}
                  <Button
                    variant={isReconciled(row.step) ? "quiet" : "secondary"}
                    aria-label={`تابع ${row.number}`}
                    onClick={() => setFollowing(row)}
                  >
                    {isReconciled(row.step) ? "غيّره" : "تابعه"}
                  </Button>
                </span>
              )
            }
          />
          <Totals one={one} side={side} />
          {carrier.disputedLines > 0 && (
            <Notice tone="neutral">
              <span className="flex flex-wrap items-center justify-between gap-3">
                مبالغ موقوفة تنتظر الحسم من حسابها.
                <ButtonLink href={`/carriers/${carrier.id}/account?filter=disputed`}>
                  افتحها
                </ButtonLink>
              </span>
            </Notice>
          )}
        </>
      ) : (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
      {following && (
        <FollowDialog
          row={following}
          readsPortal={carrier.portalUsers > 0}
          onClose={() => setFollowing(undefined)}
        />
      )}
      {holding && <HoldDialog row={holding} onClose={() => setHolding(undefined)} />}
    </Page>
  );
}

const STEP_CHOICES: Record<(typeof OUR_STEPS)[number], { label: string; about: string }> = {
  open: { label: "لم تُراجع", about: "ترجع كما كانت" },
  asked: { label: "نسأل الشركة", about: "تبقى بين ما ينتظر حتى تجيب" },
  ours: { label: "الصحيح عندنا", about: "تصحح الشركة كشفها، وينتهي الفرق" },
  theirs: { label: "الصحيح عندها", about: "اكتب ما صححناه عندنا. هذا الاختيار لا يصححه وحده" },
};

function FollowDialog({
  row: { id, number, step: was, reasons },
  readsPortal,
  onClose,
}: {
  row: ReconcileRow;
  /** لها من يدخل بوابتها، فتقرأ ما نكتبه */
  readsPortal: boolean;
  onClose: () => void;
}) {
  const [step, setStep] = useState<ReconcileStep>();
  const save = useSave((note: string | undefined) =>
    api(`/carrier-reconciliation-rows/${id}/step`, {
      ...{ method: "POST", body: { was, step, note } },
    }),
  );
  const errors = fieldErrors(save.error);
  const why = reasons[0] && RECONCILE_REASONS[reasons[0]];
  return (
    <Dialog
      title={`ما الصحيح في ${number}؟`}
      {...(why && { description: `${why[0]}. ${why[1]}.` })}
      onClose={onClose}
    >
      <form
        className="grid gap-4"
        onSubmit={(event) => save.mutate(formObject(event).note, { onSuccess: onClose })}
      >
        <RadioCards
          title="ماذا وجدت؟"
          name="step"
          options={OUR_STEPS.filter((value) => value !== was).map((value) => ({
            ...{ value, ...STEP_CHOICES[value] },
          }))}
          chosen={step}
          onChoose={setStep}
          error={errors.step}
        />
        <TextArea
          label={step === "asked" ? "ماذا تسألها؟" : "ملاحظة"}
          name="note"
          required={step === "theirs"}
          error={errors.note}
          hint={readsPortal ? "تقرؤها الشركة في بوابتها، بلا اسمك" : "يقرؤها من يتابع بعدك"}
        />
        <FormActions save={save} label="احفظ" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

/** كأن الشركة قالت المبلغ في خبرها: يقف السطر حتى يُحسم من حسابها، ولا يدخل تسوية قبله */
function HoldDialog({ row, onClose }: { row: ReconcileRow; onClose: () => void }) {
  const save = useSave((note: string | undefined) =>
    api(`/carrier-reconciliation-rows/${row.id}/hold`, { method: "POST", body: { note } }),
  );
  return (
    <Dialog
      title={`إيقاف مبلغ ${row.number}`}
      description="يقف مبلغ هذه الشحنة وحده، فلا يدخل تسوية حتى يُحسم من حساب الشركة. بقية الحساب يكمل."
      onClose={onClose}
    >
      <form
        className="grid gap-4"
        onSubmit={(event) => save.mutate(formObject(event).note, { onSuccess: onClose })}
      >
        <TextArea label="ملاحظة" name="note" error={fieldErrors(save.error).note} />
        <FormActions save={save} label="أوقفه" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
