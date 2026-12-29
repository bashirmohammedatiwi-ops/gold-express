"use client";

import clsx from "clsx";
import { X } from "lucide-react";
import { Dialog as RadixDialog } from "radix-ui";
import { type ReactNode, useRef, useState } from "react";
import { useUnsaved } from "@/lib/unsaved";
import { Button } from "./button";
import { FormError } from "./feedback";

/** نافذة، وعلى الهاتف ورقة من أسفله بعرضه كله */
export function Dialog({
  title,
  description,
  onClose,
  dismissable = true,
  wide = false,
  children,
}: {
  title: string;
  description?: string;
  onClose: () => void;
  /** false للمعلومات التي تظهر مرة واحدة، حتى لا تضيع بضغطة خارج النافذة */
  dismissable?: boolean;
  /** نموذج طويل بعمودين */
  wide?: boolean;
  children: ReactNode;
}) {
  const keepOpen = (event: Event) => {
    if (!dismissable) event.preventDefault();
  };
  const { mark, clear, isMarked } = useUnsaved();
  const body = useRef<HTMLDivElement>(null);
  const [isAsking, setAsking] = useState(false);
  // بعد الحفظ قد يبقى في النافذة جوابه وحده، فلا شيء يضيع
  const losesText = () => isMarked() && body.current?.querySelector("form") !== null;
  const close = () => (losesText() ? setAsking(true) : onClose());
  return (
    <RadixDialog.Root open onOpenChange={(open) => !open && close()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 bg-[#0a0d29]/60" />
        <RadixDialog.Content
          onInteractOutside={keepOpen}
          onEscapeKeyDown={keepOpen}
          {...(description ? {} : { "aria-describedby": undefined })}
          className={clsx(
            "fixed z-50 mx-auto flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden rounded-t-panel bg-panel text-ink max-sm:inset-x-0 max-sm:bottom-0 sm:inset-x-4 sm:top-1/2 sm:-translate-y-1/2 sm:rounded-b-panel",
            wide ? "sm:max-w-3xl" : "sm:max-w-lg",
          )}
        >
          <div className="flex items-start justify-between gap-4 px-6 pt-6 pb-4">
            <div>
              <RadixDialog.Title className="font-display text-lg font-bold">
                {title}
              </RadixDialog.Title>
              {description && (
                <RadixDialog.Description className="mt-1 text-sm text-muted">
                  {description}
                </RadixDialog.Description>
              )}
            </div>
            {dismissable && (
              <RadixDialog.Close
                aria-label="إغلاق"
                className="-m-2 rounded-control p-2 text-muted hover:bg-sand hover:text-ink"
              >
                <X aria-hidden className="size-5" />
              </RadixDialog.Close>
            )}
          </div>
          {/* العنوان والأزرار ثابتة، وما بينهما ينزلق */}
          <div
            ref={body}
            data-dialog
            onInput={mark}
            onReset={clear}
            className="scroll-pb-24 overflow-y-auto px-6 pt-1 pb-6"
          >
            {children}
          </div>
          {isAsking && <AskBeforeLosing onStay={() => setAsking(false)} onLeave={onClose} />}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

/** ضغطة خارج النافذة أو مفتاح الخروج لا يمسحان ما كُتب بلا سؤال */
const AskBeforeLosing = ({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) => (
  <div
    role="alertdialog"
    aria-label="لم تحفظ ما كتبته"
    className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-gold-wash px-6 py-4"
  >
    <b className="text-gold-text">لم تحفظ ما كتبته.</b>
    <span className="flex gap-2">
      <Button variant="danger" onClick={onLeave}>
        أغلق بلا حفظ
      </Button>
      <Button autoFocus onClick={onStay}>
        أكمل
      </Button>
    </span>
  </div>
);

/** آخر النموذج: رسالة الخطأ وزرا الحفظ والإلغاء */
export function FormActions({
  save,
  label,
  onCancel,
}: {
  save: { error: Error | null; isPending: boolean };
  label: string;
  onCancel?: () => void;
}) {
  return (
    <div className="col-span-full flex flex-col gap-4 in-data-dialog:sticky in-data-dialog:-bottom-6 in-data-dialog:z-10 in-data-dialog:-mx-6 in-data-dialog:-mb-6 in-data-dialog:bg-panel in-data-dialog:px-6 in-data-dialog:pt-3 in-data-dialog:pb-6">
      <FormError error={save.error} />
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button variant="secondary" onClick={onCancel}>
            رجوع
          </Button>
        )}
        <Button type="submit" busy={save.isPending}>
          {label}
        </Button>
      </div>
    </div>
  );
}
