"use client";

import { can, isShipmentNumber, LABELS_BY_NUMBER, type WaitingLabels } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Check, Printer } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button, ButtonLink, FormError } from "@/components/ui";
import { api } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";
import { LabelSizeSelect, useLabelPaper } from "./label-paper";

/** ملف الملصقات يبنيه السيرفر ويُفتح في نافذة منفصلة للطباعة */
export function LabelsLink({
  numbers,
  source = "labels",
  variant = "primary",
  onOpen,
  children,
}: {
  numbers: readonly string[];
  /** شحنات دخلت، أو قطع ليلة النقل قبل أن تدخل */
  source?: "labels" | "opening-labels";
  variant?: "primary" | "secondary" | "gold";
  onOpen?: () => void;
  children: ReactNode;
}) {
  const me = useMe();
  const paper = useLabelPaper();
  const [opened, setOpened] = useState("");
  if (!can(me, source === "labels" ? "shipments.read" : "shipments.store")) return null;
  const selected = [...new Set(numbers)];
  if (!selected.length || selected.length > LABELS_BY_NUMBER || !selected.every(isShipmentNumber))
    return null;
  const list = selected.join(",");
  const link = (
    <div className="inline-flex min-w-0 max-w-full items-center gap-1">
      <ButtonLink
        className="min-w-0 shrink! text-center whitespace-normal! max-sm:px-2! max-sm:text-sm"
        variant={variant}
        href={`/api/${source}?numbers=${list}&paper=${paper}`}
        target="_blank"
        rel="noreferrer"
        prefetch={false}
        onClick={() => {
          setOpened(list);
          onOpen?.();
        }}
      >
        <Printer aria-hidden className="hidden size-4 shrink-0 sm:block" />
        {children}
      </ButtonLink>
      <LabelSizeSelect paper={paper} />
    </div>
  );
  const marks = source === "labels" && (can(me, "shipments.write") || can(me, "shipments.store"));
  if (!marks || opened !== list) return link;
  return (
    <div className="inline-flex min-w-0 max-w-full flex-col items-stretch gap-1.5">
      {link}
      <MarkPrinted numbers={list} />
    </div>
  );
}

/**
 * فتح الملف لا يعني أنه خرج من الطابعة، فيقوله من طبع. زر لا نافذة، فلا يوقف من يُدخل شحنة بعد شحنة.
 * ولا يظهر لما طُبع من قبل أو استلمناه.
 */
function MarkPrinted({ numbers }: { numbers: string }) {
  const waiting = useQuery({
    queryKey: ["labels-waiting", numbers],
    queryFn: () => api<WaitingLabels>(`/labels/waiting?numbers=${numbers}`),
  }).data?.numbers;
  const save = useSave((body: WaitingLabels) => api("/labels/printed", { method: "POST", body }));
  if (!waiting?.length) return null;
  return (
    <>
      <Button
        variant="secondary"
        title="سجّل أنها خرجت من الطابعة"
        busy={save.isPending}
        onClick={() => save.mutate({ numbers: waiting })}
      >
        <Check aria-hidden className="size-4 shrink-0" />
        {waiting.length === 1 ? "طُبع الملصق" : `طُبعت كلها (${formatNumber(waiting.length)})`}
      </Button>
      <FormError error={save.error} />
    </>
  );
}
