"use client";

import { LABEL_PAPERS, type LabelPaper } from "@dahab/shared";
import { Printer } from "lucide-react";
import { type ComponentProps, type ReactNode, useState, useSyncExternalStore } from "react";
import { RadioCards } from "@/components/radio-cards";
import { Button, ButtonLink, Dialog, FormError } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { send } from "../api";

const PAPERS = {
  label: { label: "طابعة ملصقات", about: "ملصق لكل طلب، 10×15 سم" },
  a4: { label: "طابعة عادية، ورق A4", about: "أربعة ملصقات في الورقة، تقصّها وتلصقها" },
} as const satisfies Record<LabelPaper, object>;
const KEPT = "label-paper";

/** طابعة هذا الجهاز، فلا يُسأل عنها كل مرة */
function usePaper(): [LabelPaper, (paper: LabelPaper) => void] {
  const kept = useSyncExternalStore(
    (notify) => {
      window.addEventListener("storage", notify);
      return () => window.removeEventListener("storage", notify);
    },
    () => localStorage.getItem(KEPT),
    () => null,
  );
  const [chosen, setChosen] = useState<LabelPaper>();
  const paper = chosen ?? (kept === "a4" ? "a4" : "label");
  return [
    paper,
    (next) => {
      setChosen(next);
      localStorage.setItem(KEPT, next);
    },
  ];
}

/**
 * يفتح ملف الملصقات في لسان وحده، ثم يسأل: هل خرجت؟ فتح الملف لا يعني أنها طُبعت،
 * وبجوابه وحده نقول عن الطلب إن ملصقه جاهز.
 */
export function PrintLabels({
  numbers,
  onPrinted,
  children,
  ...button
}: {
  numbers: readonly string[];
  onPrinted?: () => void;
  children: ReactNode;
} & Pick<ComponentProps<typeof Button>, "variant" | "size" | "disabled" | "className">) {
  const [isOpen, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" {...button} onClick={() => setOpen(true)}>
        <Printer aria-hidden className="size-5" />
        {children}
      </Button>
      {isOpen && (
        <PrintDialog
          numbers={numbers}
          onPrinted={() => {
            setOpen(false);
            onPrinted?.();
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function PrintDialog({
  numbers,
  onPrinted,
  onClose,
}: {
  numbers: readonly string[];
  onPrinted: () => void;
  onClose: () => void;
}) {
  const [paper, setPaper] = usePaper();
  const [isSent, setSent] = useState(false);
  const save = useSave(() => send("/labels/printed", { numbers }));
  const isOne = numbers.length === 1;
  if (isSent) {
    return (
      <Dialog
        title={isOne ? "هل خرج الملصق؟" : "هل خرجت الملصقات كلها؟"}
        description="نسأل لأن الطابعة قد تتوقف، فلا نقول إنه مطبوع وهو ليس بيدك."
        onClose={onClose}
      >
        <div className="grid gap-2.5">
          <FormError error={save.error} />
          <Button
            size="main"
            busy={save.isPending}
            onClick={() => save.mutate(undefined, { onSuccess: onPrinted })}
          >
            {isOne ? "نعم، طُبع" : `نعم، طُبعت كلها (${formatNumber(numbers.length)})`}
          </Button>
          <Button variant="secondary" onClick={() => setSent(false)}>
            لا، اطبع مرة ثانية
          </Button>
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog title={isOne ? "طباعة الملصق" : "طباعة الملصقات"} onClose={onClose}>
      <div className="grid gap-4">
        <RadioCards
          title="على ماذا تطبع؟"
          name="paper"
          options={LABEL_PAPERS.map((value) => ({ value, ...PAPERS[value] }))}
          chosen={paper}
          onChoose={setPaper}
          error={undefined}
        />
        <ButtonLink
          variant="gold"
          size="main"
          href={`/api/merchant-app/labels?numbers=${numbers.join(",")}&paper=${paper}`}
          target="_blank"
          rel="noreferrer"
          prefetch={false}
          onClick={() => setSent(true)}
        >
          <Printer aria-hidden className="size-5" />
          {isOne ? "افتح الملصق واطبعه" : `افتح الملصقات واطبعها (${formatNumber(numbers.length)})`}
        </ButtonLink>
        <p className="text-center text-xs text-muted">
          يُفتح في لسان آخر. اطبعه منه، ثم ارجع إلى هنا.
        </p>
      </div>
    </Dialog>
  );
}
