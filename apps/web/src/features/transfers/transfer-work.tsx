"use client";

import {
  type CountInput,
  TRANSFER_KIND_LABELS,
  TRANSFER_STATUS_LABELS,
  type TransferAction,
  type TransferDetail,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import {
  Badge,
  BigAmount,
  Button,
  FormError,
  Lines,
  ListState,
  More,
  Notice,
  Panel,
  WorkPanel,
} from "@/components/ui";
import { CountLines, Difference } from "@/features/cash/difference";
import { CountPanel } from "@/features/cash/note-counter";
import { DownloadButton } from "@/features/downloads/download-button";
import { api, RequestError } from "@/lib/api";
import { formatMoment, formatNumber } from "@/lib/format";
import { transferQuery } from "@/lib/money-queries";
import { useMoneyReader } from "@/lib/money-reader";
import { useMe, useSave } from "@/lib/queries";
import { ParcelForm } from "./parcel-form";
import { RequiredSums } from "./required-sums";

/** نقل واحد من اعتماده إلى استلامه. الشاشة تعرض الخطوة التي ينتظرها هذا المستخدم */
export function TransferWork({ id }: { id: number }) {
  const query = useQuery(transferQuery(id, useMoneyReader()));
  const [again, setAgain] = useState(false);
  const transfer = query.isSuccess && query.data.id === id ? query.data : undefined;
  if (!transfer) {
    return (
      <Panel>
        <ListState query={{ ...query, data: undefined }} empty={false} emptyText="" />
      </Panel>
    );
  }
  const { status, actions } = transfer;
  const isFirstReceive = actions.includes("receive") && transfer.receiveCounts.length === 0;
  if (
    (again &&
      (actions.includes("count") || actions.includes("receive") || actions.includes("pack"))) ||
    (status === "approved" && actions.includes("count")) ||
    isFirstReceive
  ) {
    return (
      <Counting transfer={transfer} {...(again ? { onClose: () => setAgain(false) } : {})}>
        <Intro transfer={transfer} />
      </Counting>
    );
  }
  if (actions.includes("pack") && transfer.seal === null) {
    return (
      <ParcelForm transfer={transfer} onRecount={() => setAgain(true)}>
        <Sent transfer={transfer} />
      </ParcelForm>
    );
  }
  return (
    <WorkPanel
      actions={
        actions.length > 0 && (
          <Actions key={status} transfer={transfer} onRecount={() => setAgain(true)} />
        )
      }
    >
      <Sent transfer={transfer} />
      <Path transfer={transfer} />
    </WorkPanel>
  );
}

const Intro = ({ transfer: { kind, senderName, carrierName, seal, status } }: Props) => (
  <p>
    <b className="block text-lg">
      {status === "sent" ? "عدّ ما وصلك" : `عدّ ما سترسله: ${TRANSFER_KIND_LABELS[kind]}`}
    </b>
    <span className="text-muted">
      {status === "sent"
        ? `من ${senderName}${carrierName ? `، مع ${carrierName}` : ""}${seal ? `، ختم الكيس ${seal}` : ""}. ما أُرسل يظهر بعد عدّك.`
        : `${kind === "remit" ? "أبقِ في الصندوق رصيد التشغيل ودفعات التجار الجاهزة، وعدّ الباقي كله. " : ""}المطلوب يظهر بعد عدّك.`}
    </span>
  </p>
);

interface Props {
  transfer: TransferDetail;
}

/** عدّ المرسل أو المستلم. الأعداد كلها محفوظة */
function Counting({
  transfer: { id, status },
  onClose,
  children,
}: Props & { onClose?: () => void; children: ReactNode }) {
  const step = status === "sent" ? "receive" : "count";
  const expectedUserId = useMe().id;
  const save = useSave(({ notes }: CountInput) =>
    api(`/cash-transfers/${id}/${step}`, { expectedUserId, method: "POST", body: { notes } }),
  );
  return (
    <CountPanel
      save={{ ...save, mutate: (input) => save.mutate(input, { onSuccess: () => onClose?.() }) }}
      onCancel={onClose}
      ofBox={false}
    >
      {children}
    </CountPanel>
  );
}

const TITLES = { remit: "ترسل للإدارة", fund: "ترسل للفرع", handover: "تسلّم لزميلك" };

/** المبلغ المعدود، وفرقه عمّا يجب إرساله */
function Sent({ transfer }: Props) {
  const { kind, status, required, sent, sums, sendCounts, id } = transfer;
  const counted = sent ?? sendCounts.at(-1)?.total ?? null;
  const isLeaving = status === "counted";
  const isFund = kind === "fund";
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <BigAmount label={isLeaving ? TITLES[kind] : TRANSFER_KIND_LABELS[kind]}>
          {counted === null ? "لم يُعدّ بعد" : formatNumber(counted)}
        </BigAmount>
        <div className="flex items-center gap-2.5">
          <Badge tone={transfer.isLate ? "bad" : "neutral"}>
            {transfer.isLate ? "تأخر استلامه" : TRANSFER_STATUS_LABELS[status]}
          </Badge>
          <DownloadButton name="cash-transfer" filters={{ id }} label="نزّل الورقة" />
        </div>
      </div>
      {isLeaving && counted !== null && required !== null && (
        <Difference
          amount={counted - required}
          note={
            counted === required
              ? undefined
              : isFund
                ? `مبلغ التمويل ${formatNumber(required)}. أعد العدّ حتى يطابقه.`
                : `المطلوب ${formatNumber(required)}. أرسل ما عددته كما هو، والنقص تُفتح له قضية.`
          }
        />
      )}
      {sums && !isFund && (
        <More label="كيف حُسب المطلوب؟">
          <RequiredSums sums={sums} required={required} />
        </More>
      )}
    </>
  );
}

/** من مرّ عليه النقد، وما عدّه كل طرف */
function Path({ transfer }: Props) {
  const { sendCounts, receiveCounts, sent, received, witnesses, caseIds } = transfer;
  const lastReceived = received ?? receiveCounts.at(-1)?.total;
  const people: [string, string | null][] = [
    ["اعتمده", transfer.approvedByName],
    [transfer.sentAt ? "عدّه وأرسله" : sendCounts.length > 0 ? "عدّه" : "يعدّه", transfer.senderName],
    ["رقم الختم", transfer.seal],
    ["يحمله", transfer.carrierName],
    ["خرج", transfer.sentAt && formatMoment(transfer.sentAt)],
    [transfer.receivedAt ? "استلمه" : "يستلمه", transfer.receiverName],
    ["وصل", transfer.receivedAt && formatMoment(transfer.receivedAt)],
    ["شهد على الفرق", transfer.acceptedByName],
    ["ملاحظة", transfer.note],
  ];
  return (
    <>
      <Lines
        items={[
          ...people.flatMap(([label, value]) => (value ? [[label, value] as const] : [])),
          ...witnesses.map(
            ({ name, confirmedAt }) =>
              [`الشاهد ${name}`, confirmedAt ? "أكد العدّ والختم" : "ننتظر تأكيده"] as const,
          ),
        ]}
      />
      {receiveCounts.length > 0 && <CountLines counts={receiveCounts} />}
      {lastReceived !== undefined && sent !== null && <Difference amount={lastReceived - sent} />}
      {caseIds.length > 0 && (
        <Notice tone="warn">فُتحت قضية بالفرق: {caseIds.map((id) => `رقم ${id}`).join("، ")}</Notice>
      )}
    </>
  );
}

function Actions({ transfer, onRecount }: Props & { onRecount: () => void }) {
  const { id, actions, sent, sendCounts } = transfer;
  const [cancelling, setCancelling] = useState(false);
  const expectedUserId = useMe().id;
  const step = useSave(({ name, body }: { name: string; body?: object }) =>
    api(`/cash-transfers/${id}/${name}`, { expectedUserId, method: "POST", ...(body && { body }) }),
  );
  const has = (action: TransferAction) => actions.includes(action);
  const amount = formatNumber(sent ?? sendCounts.at(-1)?.total ?? 0);
  // الإرسال لن ينجح مهما ضغطه، فيبقى له العدّ وحده
  const mustRecount = step.error instanceof RequestError && step.error.code === "box_moved";
  const now = (name: string, label: string, body?: object) => (
    <Button
      size="main"
      variant="gold"
      busy={step.isPending}
      onClick={() => step.mutate({ name, ...(body && { body }) })}
    >
      {label}
    </Button>
  );
  return (
    <>
      <FormError error={step.error} />
      {has("witness") && now("witness", `أشهد: ${amount}، والختم سليم`)}
      {has("send") && !mustRecount && now("send", `أرسل ${amount}`)}
      {has("accept") && now("accept", "أشهد على الفرق", { note: null })}
      {(has("count") || has("receive")) && (
        <Button size="main" variant={mustRecount ? "gold" : "secondary"} onClick={onRecount}>
          عدّ مرة ثانية
        </Button>
      )}
      {has("cancel") && (
        <Button size="main" variant="quiet" onClick={() => setCancelling(true)}>
          ألغِه
        </Button>
      )}
      {cancelling && (
        <NoteDialog
          expectedUserId={expectedUserId}
          path={`/cash-transfers/${id}/cancel`}
          title="إلغاء النقل"
          description="يبقى النقد في صندوقه"
          label="السبب"
          action="ألغِه"
          onClose={() => setCancelling(false)}
        />
      )}
    </>
  );
}
