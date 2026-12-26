"use client";

import { SCAN_KIND_LABELS, type ScanSession } from "@dahab/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Check, Keyboard, ScanBarcode, WifiOff, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { Button, FormError } from "@/components/ui";
import { api } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { ParcelChoiceDialog } from "./parcel-choice-dialog";
import { ScannerInput } from "./scanner-input";
import { TypedCodeDialog } from "./typed-code-dialog";
import { useScanner } from "./use-scanner";
import { WaitingDialog } from "./waiting-dialog";

type Overlay = { is: "typed"; code: string } | { is: "waiting" } | { is: "missing" };

/** شاشة المسح تملأ الجهاز. لونها هو الجواب، ويُقرأ من بعيد */
export function ScanScreen({ session, back }: { session: ScanSession; back: string }) {
  const router = useRouter();
  const client = useQueryClient();
  const {
    last,
    counters = session.counters,
    pending,
    offline,
    scan,
    ...asked
  } = useScanner(session.id);
  const [overlay, setOverlay] = useState<Overlay>();
  const closeOverlay = () => setOverlay(undefined);
  const leave = () => {
    client.invalidateQueries();
    router.replace(back);
  };
  const end = useMutation({
    mutationFn: () =>
      api(`/scan-sessions/${session.id}/close`, {
        method: "POST",
        body: { reportMissing: false, note: null },
      }),
    onSuccess: leave,
  });
  const { expected, scanned, missing } = counters;
  const isComplete = expected > 0 && missing === 0;
  const surface = !last ? "bg-hero" : last.ok ? "bg-[#0f6b45]" : "bg-[#b0271d]";
  const finish = () =>
    session.kind === "stocktake" && missing > 0 ? setOverlay({ is: "missing" }) : end.mutate();

  return (
    <main className={clsx("flex h-dvh flex-col on-blue", surface)}>
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <h1 className="text-xl">
          {SCAN_KIND_LABELS[session.kind]}
          {session.subject && <span className="font-normal">، {session.subject}</span>}
        </h1>
        <Button variant="secondary" busy={end.isPending} disabled={pending > 0} onClick={finish}>
          إنهاء
        </Button>
      </header>
      {offline && (
        <p role="alert" className="flex items-center gap-2 bg-gold px-5 py-2.5 text-[#12163a]">
          <WifiOff aria-hidden className="size-5" />
          انقطع الاتصال. {formatNumber(pending)} محفوظة في هذا الجهاز، وتُرسل وحدها عند رجوعه.
        </p>
      )}
      <FormError error={end.error} />
      <div
        role="status"
        className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center"
      >
        <ResultText last={last} isComplete={isComplete} />
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-4 px-5 py-5">
        <Button variant="quiet" onClick={() => setOverlay({ is: "typed", code: "" })}>
          <Keyboard aria-hidden className="size-5" />
          اكتب الرقم
        </Button>
        <p dir="ltr" className="figure text-4xl">
          {formatNumber(scanned)}
          {expected > scanned && ` / ${formatNumber(expected)}`}
        </p>
        {missing > 0 ? (
          <Button variant="quiet" onClick={() => setOverlay({ is: "waiting" })}>
            الباقي {formatNumber(missing)}
          </Button>
        ) : (
          <span className="w-24" />
        )}
      </footer>
      <ScannerInput
        paused={overlay !== undefined || asked.choices !== undefined}
        onScan={(code) => scan(code)}
        onTyped={(code) => setOverlay({ is: "typed", code })}
      />
      {asked.choices && (
        <ParcelChoiceDialog choices={asked.choices} onPick={scan} onClose={asked.forgetChoices} />
      )}
      {overlay?.is === "typed" && (
        <TypedCodeDialog code={overlay.code} onScan={scan} onClose={closeOverlay} />
      )}
      {overlay?.is === "waiting" && <WaitingDialog sessionId={session.id} onClose={closeOverlay} />}
      {overlay?.is === "missing" && (
        <NoteDialog
          path={`/scan-sessions/${session.id}/close`}
          body={{ reportMissing: true }}
          title={`بقيت ${formatNumber(missing)} لم تُمسح`}
          description="تُفتح لكل واحدة قضية فقدان، وتُغلق وحدها إذا مُسحت لاحقاً"
          label="ما تعرفه عنها"
          action={`أبلّغ عن ${formatNumber(missing)} وأنهي الجرد`}
          onDone={leave}
          onClose={closeOverlay}
        />
      )}
    </main>
  );
}

function ResultText({
  last,
  isComplete,
}: {
  last: ReturnType<typeof useScanner>["last"];
  isComplete: boolean;
}) {
  if (!last) {
    return (
      <>
        <ScanBarcode aria-hidden className="size-24" />
        <p className="figure text-3xl">امسح أول شحنة</p>
      </>
    );
  }
  const Icon = last.ok ? Check : X;
  // مكان الشحنة هو ما يحتاجه الموظف. بلا مكان يكفي جواب واحد
  const answer = last.place?.name ?? (last.ok ? (isComplete ? "اكتملت" : "تمام") : last.message);
  return (
    <>
      <Icon aria-hidden className="size-24" strokeWidth={3} />
      <p className="figure text-4xl leading-snug sm:text-6xl">{answer}</p>
      <p className="text-xl">
        {answer !== last.message && <span className="block">{last.message}</span>}
        <bdi dir="ltr" className="text-on-brand-muted tabular-nums">
          {last.code}
        </bdi>
      </p>
    </>
  );
}
