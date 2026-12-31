"use client";

import { Printer } from "lucide-react";
import { type ComponentProps, type ReactNode, useState } from "react";
import { Button, ButtonLink, Dialog, FormError } from "@/components/ui";
import { LabelSizeCards, useLabelPaper } from "@/features/shipments/label-paper";
import { formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { send } from "../api";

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
  const paper = useLabelPaper();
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
        <LabelSizeCards paper={paper} />
        <p className="text-sm text-muted">
          {paper === "a4"
            ? "أربعة ملصقات في كل ورقة، تقصّها على الخط المنقّط وتلصقها. "
            : "لكل طرد ملصق. اختر المقاس نفسه في الطابعة. "}
          اطبع بالحجم الفعلي <bdi dir="ltr">100%</bdi>.
        </p>
        <ButtonLink
          className="whitespace-normal! text-center max-sm:px-3!"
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
