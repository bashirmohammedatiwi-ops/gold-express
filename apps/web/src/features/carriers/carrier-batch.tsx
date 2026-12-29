"use client";

import {
  CARRIER_BATCH_STATUSES_TEXT,
  type CarrierBatch,
  type CarrierFile,
  type CarrierLink,
  counted,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { FileSignature, Plug } from "lucide-react";
import { useState } from "react";
import { Page } from "@/components/page";
import { StepsLine } from "@/components/steps-line";
import {
  Button,
  CheckLine,
  Dialog,
  FormActions,
  FormError,
  Headline,
  IconTile,
  ListState,
  Notice,
  Panel,
  PanelTitle,
  Row,
  Rows,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { carrierBatchQuery } from "@/lib/carrier-queries";
import { formObject } from "@/lib/form";
import { formatMoment, formatNumber } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";
import { worksAt } from "@/lib/work";

/** سلّمناها وننتظر أن تؤكد العدد. المؤكدة تنتقل وحدها، فلا يبقى هنا إلا ما لم تؤكده */
export function CarrierBatchView({ carrier, batchId }: { carrier: CarrierFile; batchId: number }) {
  const query = useQuery(carrierBatchQuery(batchId));
  const batch = query.data;
  const back = { href: `/carriers/${carrier.id}/give`, label: "رجوع إلى التسليم" };
  if (!batch) {
    return (
      <Page title={carrier.name} back={back}>
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      </Page>
    );
  }
  const left = batch.parcels.filter(({ status }) => status === "given");
  const total = batch.parcels.length;
  const confirmed = total - left.length;
  const isDone = left.length === 0;
  return (
    <Page
      title={`${carrier.name} تؤكد العدد`}
      description={`سُلّمت إلى ${batch.receiverName ?? ""}، ${formatMoment(batch.givenAt ?? batch.openedAt)}`}
      back={back}
      download={{ name: "carrier-batch", filters: { id: batch.id } }}
      header={
        <>
          <Headline
            value={formatNumber(confirmed)}
            label="أكدتها"
            figures={[
              { label: "لم تؤكدها", value: formatNumber(left.length), isAlert: !isDone },
              { label: "سلّمناها", value: formatNumber(total) },
            ]}
          />
          <StepsLine
            label="من يحمل العهدة"
            steps={[
              { label: "مسحنا", note: formatNumber(total), state: "done" },
              {
                label: "تؤكد الشركة العدد",
                note: `${formatNumber(confirmed)} من ${formatNumber(total)}`,
                state: isDone ? "done" : "now",
              },
              {
                label: "صارت بعهدتها",
                note: formatNumber(confirmed),
                state: isDone ? "now" : "next",
              },
            ]}
          />
        </>
      }
    >
      {isDone ? (
        <Notice tone="good">{CARRIER_BATCH_STATUSES_TEXT[batch.status]}</Notice>
      ) : (
        <Left batch={batch} parcels={left} carrier={carrier} />
      )}
    </Page>
  );
}

const BY_SYSTEM = {
  title: "نظامها يرسل ما وصله",
  detail: "تنتقل المؤكدة وحدها. إذا تأخر نظامها فوقّع مندوبها على القائمة وأكدها هنا.",
};
const HOW_CONFIRMED: Record<CarrierLink, { title: string; detail: string }> = {
  api: BY_SYSTEM,
  theirs: BY_SYSTEM,
  portal: {
    title: "تؤكدها الشركة من بوابتها",
    detail:
      "تعدّ ما وصلها وتؤكده، فتنتقل المؤكدة وحدها. إذا تأخرت فوقّع مندوبها على القائمة وأكدها هنا.",
  },
  manual: {
    title: "بتوقيع مندوبها على القائمة",
    detail: "نزّلها PDF واطبعها. بعد التوقيع علّم ما أكده واكتب اسمه.",
  },
};

function Left({
  batch,
  parcels,
  carrier,
}: {
  batch: CarrierBatch;
  parcels: CarrierBatch["parcels"];
  carrier: CarrierFile;
}) {
  const mayWork = worksAt(useMe(), batch.branchId, "shipments.store");
  const [ticked, setTicked] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);
  const putBack = useSave((number: string) =>
    api(`/carrier-batches/${batch.id}/put-back`, { method: "POST", body: { number } }),
  );
  const numbers = parcels.map(({ number }) => number);
  // ما أكده نظامها ونحن نعلّم خرج من القائمة
  const chosen = numbers.filter((number) => ticked.includes(number));
  const isManual = carrier.link === "manual";
  return (
    <div className="grid items-start gap-5 xl:grid-cols-2">
      <Panel waiting>
        <PanelTitle
          aside={
            mayWork &&
            chosen.length < numbers.length && (
              <Button variant="quiet" onClick={() => setTicked(numbers)}>
                علّم الكل
              </Button>
            )
          }
        >
          لم تؤكدها بعد
        </PanelTitle>
        <Rows>
          {parcels.map(({ number, recipientName, areaName, codAmount }) => (
            <Row
              key={number}
              title={
                <CheckLine
                  checked={ticked.includes(number)}
                  disabled={!mayWork}
                  onChange={(on) =>
                    setTicked(on ? [...ticked, number] : ticked.filter((one) => one !== number))
                  }
                >
                  {recipientName ?? number}
                </CheckLine>
              }
              detail={[number, areaName, formatNumber(codAmount)].filter(Boolean).join("، ")}
              aside={
                mayWork && (
                  <Button
                    variant="secondary"
                    aria-label={`وجدت ${number} عندنا، أعدها إلى الرف`}
                    busy={putBack.isPending && putBack.variables === number}
                    onClick={() => putBack.mutate(number)}
                  >
                    وجدتها عندنا
                  </Button>
                )
              }
            />
          ))}
        </Rows>
        <div className="flex flex-col gap-3 p-5 pt-2">
          <p className="text-xs text-muted">ما زالت بعهدتنا. ما وجدته عندنا يرجع إلى رفه.</p>
          <FormError error={putBack.error} />
          {mayWork && (
            <Button
              variant={isManual ? "gold" : "secondary"}
              size="main"
              disabled={chosen.length === 0}
              onClick={() => setConfirming(true)}
            >
              {chosen.length === 0
                ? "علّم ما أكدته الشركة"
                : `أكدت الشركة ${counted(chosen.length, "shipment", "object")}`}
            </Button>
          )}
        </div>
      </Panel>
      <Panel className="bg-sand!">
        <PanelTitle>كيف تؤكد؟</PanelTitle>
        <Rows>
          <Row
            mark={<IconTile icon={isManual ? FileSignature : Plug} tone="brand" />}
            {...HOW_CONFIRMED[carrier.link]}
          />
        </Rows>
      </Panel>
      {confirming && (
        <ConfirmDialog batch={batch} numbers={chosen} onClose={() => setConfirming(false)} />
      )}
    </div>
  );
}

function ConfirmDialog({
  batch,
  numbers,
  onClose,
}: {
  batch: CarrierBatch;
  numbers: string[];
  onClose: () => void;
}) {
  const save = useSave((confirmedBy: string | undefined) =>
    api(`/carrier-batches/${batch.id}/confirm`, { method: "POST", body: { numbers, confirmedBy } }),
  );
  return (
    <Dialog
      title={`أكدت الشركة ${counted(numbers.length, "shipment", "object")}`}
      description="تصير بعهدتها من هذه اللحظة، وتُسأل عن مبلغها"
      onClose={onClose}
    >
      <form
        onSubmit={(event) => save.mutate(formObject(event).confirmedBy, { onSuccess: onClose })}
        className="grid gap-4"
      >
        <TextField
          label="من وقّع من الشركة؟"
          name="confirmedBy"
          defaultValue={batch.receiverName ?? ""}
          required
        />
        <FormActions save={save} label="صارت بعهدتها" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
