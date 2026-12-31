"use client";

import { SCAN_KIND_LABELS, type ScanSession } from "@dahab/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Keyboard, WifiOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { Button, ButtonLink, FormError } from "@/components/ui";
import { api } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { ArrivalEndDialog } from "./arrival-end-dialog";
import { CameraScan } from "./camera-scan";
import { OtherTripDialog } from "./other-trip-dialog";
import { ParcelChoiceDialog } from "./parcel-choice-dialog";
import { ResultText, surfaceOf } from "./scan-result";
import { ScannerInput } from "./scanner-input";
import { TypedCodeDialog } from "./typed-code-dialog";
import { useScanner } from "./use-scanner";
import { WaitingDialog } from "./waiting-dialog";

type Overlay = { is: "typed"; code: string } | { is: "waiting" } | { is: "missing" };

/** شاشة المسح تملأ الجهاز. لونها هو الجواب، ويُقرأ من بعيد */
export function ScanScreen({ session, back }: { session: ScanSession; back: string }) {
  const me = useMe();
  return <ScanTab key={`${me.id}:${session.id}`} session={session} back={back} />;
}

// قبل استعادة أي مسحة: النافذة الأخرى قد تحمل مسحات في الذاكرة وحدها.
// القفل للجلسة كلها حتى لو تبدّل الحساب في نافذة أخرى على الجهاز نفسه.
function ScanTab({ session, back }: { session: ScanSession; back: string }) {
  const [state, setState] = useState<"checking" | "active" | "occupied" | "failed">("checking");
  useEffect(() => {
    // في المتصفحات القديمة يبقى تحقّق التخزين المشترك عند الإنهاء.
    if (!navigator.locks) {
      setState("active");
      return;
    }
    let released = false;
    let release: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    void navigator.locks
      .request(`scan-session:${session.id}`, { ifAvailable: true }, (lock) => {
        if (released) return;
        if (!lock) {
          setState("occupied");
          return;
        }
        setState("active");
        return held;
      })
      .catch(() => {
        if (!released) setState("failed");
      });
    return () => {
      released = true;
      release();
    };
  }, [session.id]);
  if (state === "active") return <SessionScreen session={session} back={back} />;
  return (
    <main className="grid min-h-dvh place-content-center gap-4 px-5 text-center">
      {state === "checking" ? (
        <p role="status">نتحقق من جلسة المسح…</p>
      ) : (
        <>
          <p role="alert" className="max-w-md text-lg font-bold">
            {state === "occupied"
              ? "هذا المسح مفتوح في نافذة أخرى. أكمل هناك وانتظر وصول كل المسحات قبل إغلاقها."
              : "تعذّر التحقق من نافذة المسح. تأكد من إغلاق النوافذ الأخرى ثم أعد المحاولة."}
          </p>
          <Button onClick={() => window.location.reload()}>أعد فتح الجلسة</Button>
          <ButtonLink variant="quiet" href={back} prefetch={false}>
            رجوع
          </ButtonLink>
        </>
      )}
    </main>
  );
}

function SessionScreen({ session, back }: { session: ScanSession; back: string }) {
  const router = useRouter();
  const client = useQueryClient();
  const {
    last,
    counters = session.counters,
    pending,
    canFinish,
    elsewhere,
    unsaved,
    unreadable,
    blocked,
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
  // الجرد والوصول ينتهيان بجواب عن الناقص
  const endsWithMissing = session.kind === "stocktake" || session.kind === "arrive";
  const finish = () => {
    if (!canFinish()) return;
    if (endsWithMissing && missing > 0) setOverlay({ is: "missing" });
    else end.mutate();
  };
  const { choices, otherTrip } = asked;
  const paused =
    end.isPending ||
    blocked ||
    overlay !== undefined ||
    choices !== undefined ||
    otherTrip !== undefined;

  return (
    <main className={clsx("flex h-dvh flex-col on-blue", surfaceOf(last))}>
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <h1 className="text-xl">
          {SCAN_KIND_LABELS[session.kind]}
          {session.subject && <span className="font-normal">، {session.subject}</span>}
        </h1>
        <Button variant="secondary" busy={end.isPending} disabled={pending > 0} onClick={finish}>
          إنهاء
        </Button>
      </header>
      {elsewhere && !pending && (
        <p role="alert" className="bg-gold px-5 py-3 font-bold text-on-gold">
          توجد مسحات معلّقة في نافذة أخرى. انتظر إرسالها أو أعد تحميل هذه الصفحة لاستعادتها قبل
          الإنهاء.
        </p>
      )}
      {blocked && (
        <p role="alert" className="bg-gold px-5 py-3 font-bold text-on-gold">
          توقف الإرسال. تحقّق من حسابك والفرع وصلاحية المسح قبل المتابعة.
        </p>
      )}
      {unsaved > 0 ? (
        <div role="alert" className="flex items-start gap-3 bg-gold px-5 py-3 text-on-gold">
          <WifiOff aria-hidden className="mt-1 size-5 shrink-0" />
          <div>
            <p className="font-bold">تعذّر حفظ المسحات على هذا الجهاز</p>
            <p>
              {offline && !blocked && "انقطع الاتصال. "}بانتظار الإرسال {formatNumber(pending)}،
              منها {formatNumber(unsaved)} في هذه الصفحة فقط. لا تغلقها حتى يكتمل الإرسال.
            </p>
          </div>
        </div>
      ) : unreadable ? (
        <p role="alert" className="bg-gold px-5 py-3 text-on-gold">
          تعذّرت قراءة سجل المسح على الجهاز. راجع آخر ما استلمه النظام قبل الإنهاء.
        </p>
      ) : (
        offline &&
        !blocked && (
          <p role="alert" className="flex items-center gap-2 bg-gold px-5 py-2.5 text-on-gold">
            <WifiOff aria-hidden className="size-5" />
            انقطع الاتصال. {formatNumber(pending)} محفوظة في هذا الجهاز، وتُرسل وحدها عند رجوعه.
          </p>
        )
      )}
      <FormError error={end.error} />
      <div
        role="status"
        className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center"
      >
        {!last && pending > 0 ? (
          <p className="figure text-3xl">بانتظار تأكيد {formatNumber(pending)} من النظام</p>
        ) : (
          <ResultText last={last} isComplete={isComplete} />
        )}
      </div>
      <CameraScan paused={paused} onScan={(code) => scan(code)} className="mx-auto px-5" />
      <footer className="flex flex-wrap items-center justify-between gap-4 px-5 py-5">
        <Button
          variant="quiet"
          disabled={blocked || end.isPending}
          onClick={() => setOverlay({ is: "typed", code: "" })}
        >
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
        paused={paused}
        onScan={(code) => scan(code)}
        onTyped={(code) => setOverlay({ is: "typed", code })}
      />
      {choices && (
        <ParcelChoiceDialog
          choices={choices}
          onPick={(code) => scan(code)}
          onClose={asked.forgetChoices}
        />
      )}
      {otherTrip && !choices && (
        <OtherTripDialog
          key={otherTrip.code}
          asked={otherTrip}
          onAccept={() => {
            asked.forgetOtherTrip();
            scan(otherTrip.code, { otherTripId: otherTrip.trip.id });
          }}
          onClose={asked.forgetOtherTrip}
        />
      )}
      {overlay?.is === "typed" && (
        <TypedCodeDialog
          code={overlay.code}
          onScan={(code, typedReason) => scan(code, { typedReason })}
          onClose={closeOverlay}
        />
      )}
      {overlay?.is === "waiting" && <WaitingDialog sessionId={session.id} onClose={closeOverlay} />}
      {overlay?.is === "missing" && session.tripId !== null && (
        <ArrivalEndDialog
          session={session}
          tripId={session.tripId}
          missing={missing}
          isLeaving={end.isPending}
          onLeave={() => end.mutate()}
          onClose={closeOverlay}
        />
      )}
      {overlay?.is === "missing" && session.tripId === null && (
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
