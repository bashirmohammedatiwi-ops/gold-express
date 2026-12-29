"use client";

import clsx from "clsx";
import { Keyboard } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ButtonLink, Dialog, Row, Rows } from "@/components/ui";
import { BulkDialog } from "@/features/bulk/bulk-dialog";
import { CodeDialog } from "@/features/scan/code-dialog";
import { ParcelChoiceDialog } from "@/features/scan/parcel-choice-dialog";
import { ResultText, surfaceOf } from "@/features/scan/scan-result";
import { ScannerInput } from "@/features/scan/scanner-input";
import { formatNumber } from "@/lib/format";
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
  const { pending, busy, stored, picked, refused, last, choices, forgetChoices, scan, drop } =
    usePicker({ storageKey, courierId, day });
  const [open, setOpen] = useState<"typing" | "picked" | "refused" | "confirm">();
  const close = () => setOpen(undefined);
  return (
    <main className={clsx("flex h-dvh flex-col on-blue", surfaceOf(last))}>
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <h1 className="text-xl">
          إسناد {dayName(day)}
          <span className="font-normal">، {courierName}</span>
        </h1>
        {pending ? (
          <span>جارٍ التحقق من {formatNumber(pending)}…</span>
        ) : (
          <ButtonLink prefetch={false} href={back}>
            رجوع
          </ButtonLink>
        )}
      </header>
      <div
        role="status"
        className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center"
      >
        <ResultText last={last} />
        {!stored && (
          <p role="alert">تعذّر حفظ القائمة على الجهاز. أكمل الإسناد قبل مغادرة الصفحة.</p>
        )}
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-4 px-5 py-5">
        <span className="flex flex-wrap gap-2">
          <Button
            variant="quiet"
            disabled={pending > 0}
            onClick={() => !busy() && setOpen("typing")}
          >
            <Keyboard aria-hidden className="size-5" />
            اكتب الرقم
          </Button>
          {picked.length > 0 && (
            <Button
              variant="quiet"
              disabled={pending > 0}
              onClick={() => !busy() && setOpen("picked")}
            >
              القائمة {formatNumber(picked.length)}
            </Button>
          )}
          {refused.length > 0 && (
            <Button
              variant="quiet"
              disabled={pending > 0}
              onClick={() => !busy() && setOpen("refused")}
            >
              المرفوض {formatNumber(refused.length)}
            </Button>
          )}
        </span>
        <Button
          size="main"
          variant="gold"
          disabled={picked.length === 0 || pending > 0}
          onClick={() => !busy() && setOpen("confirm")}
          className="max-sm:w-full"
        >
          أسندها إليه: {formatNumber(picked.length)}
        </Button>
      </footer>
      <ScannerInput
        paused={open !== undefined || choices !== undefined}
        onScan={scan}
        onTyped={scan}
      />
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
      {picked.map(({ number, name }) => (
        <Row
          key={number}
          title={<bdi dir="ltr">{number}</bdi>}
          detail={name}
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
          title={<bdi dir="ltr">{code}</bdi>}
          detail={<span className="text-bad">{message}</span>}
        />
      ))}
    </Rows>
  </Dialog>
);
