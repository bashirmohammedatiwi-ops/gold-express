"use client";

import { MOST_BULK } from "@dahab/shared";
import clsx from "clsx";
import { Keyboard, ListChecks, ListX, ScanBarcode, ShieldAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { type KeyboardEvent, useRef, useState } from "react";
import { Button, ButtonLink, Dialog, Row, Rows } from "@/components/ui";
import { BulkDialog } from "@/features/bulk/bulk-dialog";
import { CodeDialog } from "@/features/scan/code-dialog";
import { ParcelChoiceDialog } from "@/features/scan/parcel-choice-dialog";
import { ResultText, surfaceOf } from "@/features/scan/scan-result";
import { ScannerInput } from "@/features/scan/scanner-input";
import { formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { dayName } from "./dispatch-day";
import { type PickedOne, type Refused, usePicker } from "./use-picker";

/** يمسح الكومة كلها لمندوب واحد، ثم يعتمدها مرة واحدة. المرفوض يبقى بسببه */
export function PickScreen({
  courierId,
  storageKey,
  courierName,
  day,
  back,
}: {
  courierId: string;
  storageKey: string;
  courierName: string;
  day: string;
  back: string;
}) {
  const router = useRouter();
  const expectedUserId = useMe().id;
  const controls = useRef<HTMLElement>(null);
  const {
    locked,
    lock,
    pending,
    busy,
    stored,
    picked,
    refused,
    last,
    choices,
    forgetChoices,
    scan,
    drop,
  } = usePicker({ storageKey, courierId, day });
  const [open, setOpen] = useState<"typing" | "picked" | "refused" | "confirm">();
  const close = () => setOpen(undefined);
  if (locked)
    return (
      <main className="grid min-h-dvh place-content-center justify-items-center gap-4 px-6 text-center">
        <ShieldAlert aria-hidden className="size-10 text-bad" />
        <p role="alert" className="max-w-sm font-bold">
          تغيّرت جلسة العمل. ارجع إلى التوزيع وتحقق من الحساب قبل متابعة المسح.
        </p>
        <ButtonLink href={back} prefetch={false}>
          رجوع
        </ButtonLink>
      </main>
    );

  const recent = picked.at(-1);
  const rejected = refused[0];
  const remaining = MOST_BULK - picked.length;
  // لا نعرض نجاحاً بعد إخراج الشحنة من القائمة أو اعتمادها.
  const shown = last?.ok && !picked.some((row) => row.number === last.code) ? undefined : last;
  const paused = open !== undefined || choices !== undefined;
  const navigate = (event: KeyboardEvent<HTMLElement>) => {
    if (
      paused ||
      event.defaultPrevented ||
      event.altKey ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.nativeEvent.isComposing
    )
      return;
    const target = event.target;
    const scanner = event.currentTarget.querySelector<HTMLInputElement>("[data-scanner]");
    if (!scanner || !(target instanceof HTMLElement)) return;
    if (event.key === "Escape" && controls.current?.contains(target)) {
      event.preventDefault();
      scanner.focus();
    } else if (event.key === "ArrowDown" && target === scanner && !scanner.value && !busy()) {
      event.preventDefault();
      controls.current?.querySelector<HTMLButtonElement>("button:enabled")?.focus();
    }
  };
  return (
    <main
      onKeyDown={navigate}
      className={clsx("flex min-h-dvh flex-col on-blue", surfaceOf(shown))}
    >
      <header className="mx-auto grid w-full max-w-6xl gap-3 px-4 pt-4 sm:px-8 sm:pt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="min-w-0 flex-1 basis-44 text-lg wrap-anywhere sm:text-2xl">
            إسناد {dayName(day)}
            <span className="font-normal">
              ، <bdi>{courierName}</bdi>
            </span>
          </h1>
          {pending ? (
            <span aria-live="polite">جارٍ التحقق من {formatNumber(pending)}…</span>
          ) : (
            <ButtonLink prefetch={false} href={back}>
              رجوع
            </ButtonLink>
          )}
        </div>
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center justify-between gap-1 text-sm tabular-nums">
            <p>
              في الدفعة:{" "}
              <b>
                {formatNumber(picked.length)} من {formatNumber(MOST_BULK)}
              </b>
            </p>
            <p>
              {remaining
                ? `المتبقي للحد: ${formatNumber(remaining)}`
                : "اكتملت الدفعة. راجعها قبل المتابعة."}
            </p>
          </div>
          <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-white/20">
            <div
              className="h-full rounded-full bg-gold"
              style={{ width: `${(100 * picked.length) / MOST_BULK}%` }}
            />
          </div>
        </div>
      </header>
      <div
        role="status"
        aria-atomic="true"
        className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center gap-3 px-5 py-5 text-center wrap-anywhere max-sm:[&>svg]:size-16 max-sm:[&>.figure]:text-3xl"
      >
        {!shown && (recent || rejected) ? (
          <>
            <ScanBarcode aria-hidden className="size-24" />
            <p className="figure text-3xl">{remaining ? "تابع المسح" : "الدفعة ممتلئة"}</p>
            <p>
              {recent ? "ما في القائمة ينتظر اعتمادك." : "عالج سبب الرفض ثم امسح الشحنة ثانية."}
            </p>
          </>
        ) : (
          <ResultText last={shown} />
        )}
        {!stored && (
          <p role="alert">تعذّر حفظ القائمة على الجهاز. أكمل الإسناد قبل مغادرة الصفحة.</p>
        )}
      </div>
      <footer
        ref={controls}
        className="mx-auto grid w-full max-w-6xl gap-3 px-4 pb-4 sm:px-8 sm:pb-6"
      >
        {(recent || rejected) && (
          <div className="grid min-w-0 gap-2 sm:grid-cols-2">
            {recent && (
              <button
                type="button"
                aria-haspopup="dialog"
                aria-label={`القائمة ${formatNumber(picked.length)}`}
                className="grid min-w-0 gap-1 rounded-panel bg-white/15 px-4 py-3 text-start hover:bg-white/25 disabled:opacity-60 only:sm:col-span-2"
                disabled={pending > 0}
                onClick={() => !busy() && setOpen("picked")}
              >
                <span className="flex items-center gap-2 font-bold">
                  <ListChecks aria-hidden className="size-5" />
                  القائمة {formatNumber(picked.length)}
                </span>
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm">
                  آخر إضافة{" "}
                  <bdi dir="ltr" className="min-w-0 truncate font-semibold tabular-nums">
                    {recent.number}
                  </bdi>
                </span>
              </button>
            )}
            {rejected && (
              <button
                type="button"
                aria-haspopup="dialog"
                aria-label={`المرفوض ${formatNumber(refused.length)}`}
                className="grid min-w-0 gap-1 rounded-panel bg-white/15 px-4 py-3 text-start hover:bg-white/25 disabled:opacity-60 only:sm:col-span-2"
                disabled={pending > 0}
                onClick={() => !busy() && setOpen("refused")}
              >
                <span className="flex min-w-0 items-center gap-2 font-bold">
                  <ListX aria-hidden className="size-5 shrink-0" />
                  المرفوض {formatNumber(refused.length)}{" "}
                  <bdi dir="ltr" className="ms-auto min-w-0 truncate text-sm tabular-nums">
                    {rejected.code}
                  </bdi>
                </span>
                <span className="line-clamp-2 text-sm wrap-anywhere">
                  {rejected.message || "راجع السبب قبل إعادة المسح"}
                </span>
              </button>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            variant="quiet"
            aria-haspopup="dialog"
            disabled={pending > 0}
            onClick={() => !busy() && setOpen("typing")}
            className="max-sm:px-2"
          >
            <Keyboard aria-hidden className="size-5" />
            اكتب الرقم
          </Button>
          <span className="hidden text-sm text-on-brand-muted lg:block">
            ↓ للأزرار · Esc للعودة إلى الماسح
          </span>
          <Button
            size="main"
            variant="gold"
            aria-haspopup="dialog"
            disabled={!picked.length || pending > 0}
            onClick={() => !busy() && setOpen("confirm")}
            className="max-sm:grow max-sm:px-3 max-sm:text-base"
          >
            أسندها إليه: {formatNumber(picked.length)}
          </Button>
        </div>
      </footer>
      <ScannerInput paused={paused} onScan={scan} onTyped={scan} />
      {choices && <ParcelChoiceDialog choices={choices} onPick={scan} onClose={forgetChoices} />}
      {open === "typing" && (
        <CodeDialog description="كما هو على الملصق" onScan={scan} onClose={close} />
      )}
      {open === "picked" && (
        <PickedDialog
          picked={picked}
          onDrop={(number) => {
            drop([number]);
            if (picked.length === 1) close();
          }}
          onClose={close}
        />
      )}
      {open === "refused" && <RefusedDialog refused={refused} onClose={close} />}
      {open === "confirm" && (
        <BulkDialog
          action="assign"
          expectedUserId={expectedUserId}
          onBlocked={lock}
          numbers={picked.map(({ number }) => number)}
          courierId={courierId}
          day={day}
          onDone={drop}
          onClose={() => {
            close();
            if (picked.length === 0 && refused.length === 0) router.replace(back);
          }}
        />
      )}
    </main>
  );
}

/** من مسح قطعة ليست من الكومة يخرجها وحدها، ولا يبدأ من جديد */
const PickedDialog = ({
  picked,
  onDrop,
  onClose,
}: {
  picked: PickedOne[];
  onDrop: (number: string) => void;
  onClose: () => void;
}) => (
  <Dialog
    title={`في القائمة: ${formatNumber(picked.length)}`}
    description="لم تُسند بعد. أخرج ما ليس له"
    onClose={onClose}
  >
    <Rows>
      {picked.toReversed().map(({ number, name }) => (
        <Row
          key={number}
          title={
            <bdi dir="ltr" className="wrap-anywhere">
              {number}
            </bdi>
          }
          detail={<bdi className="wrap-anywhere">{name}</bdi>}
          aside={
            <Button variant="quiet" aria-label={`أخرج ${number}`} onClick={() => onDrop(number)}>
              أخرجها
            </Button>
          }
        />
      ))}
    </Rows>
  </Dialog>
);

const RefusedDialog = ({ refused, onClose }: { refused: Refused[]; onClose: () => void }) => (
  <Dialog
    title={`لم تدخل القائمة: ${formatNumber(refused.length)}`}
    description="عالج السبب ثم امسحها ثانية"
    onClose={onClose}
  >
    <Rows>
      {refused.map(({ code, message }) => (
        <Row
          key={code}
          title={
            <bdi dir="ltr" className="wrap-anywhere">
              {code}
            </bdi>
          }
          detail={<span className="text-bad wrap-anywhere">{message}</span>}
        />
      ))}
    </Rows>
  </Dialog>
);
