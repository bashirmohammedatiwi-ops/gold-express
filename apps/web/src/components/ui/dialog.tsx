"use client";

import clsx from "clsx";
import { X } from "lucide-react";
import { Dialog as RadixDialog } from "radix-ui";
import { type ReactNode, useRef, useState } from "react";
import { hasUnsaved } from "@/lib/unsaved";
import { Button } from "./button";
import { FormError } from "./feedback";

const FIELD = "input:not([type=hidden], [type=file], :disabled), select, textarea";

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
  const [opener] = useState(focusedNow);
  const body = useRef<HTMLDivElement>(null);
  const [isAsking, setAsking] = useState(false);
  const close = () => (body.current && hasUnsaved(body.current) ? setAsking(true) : onClose());
  return (
    <RadixDialog.Root open onOpenChange={(open) => !open && close()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 bg-[#0a0d29]/60" />
        <RadixDialog.Content
          onInteractOutside={keepOpen}
          onEscapeKeyDown={keepOpen}
          onOpenAutoFocus={(event) => {
            // أول ما يُركز عليه حقلها الأول، لا زر إغلاقها. وعلى الهاتف يغطيها لوح الكتابة، فلا يُفتح
            event.preventDefault();
            const field =
              matchMedia("(pointer: fine)").matches && body.current?.querySelector(FIELD);
            (field instanceof HTMLElement ? field : body.current)?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            // شاشة المسح تستعيد التركيز فور إغلاق النافذة وقبل استدعاء Radix.
            if (document.activeElement?.matches("[data-scanner]")) return;
            // ما فُتحت منه قد يكون عملاً انتهى وخرج من الشاشة
            (opener?.isConnected ? opener : document.querySelector("main"))?.focus();
          }}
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
            tabIndex={-1}
            className="outline-none scroll-pb-24 overflow-y-auto px-6 pt-1 pb-6"
          >
            {children}
          </div>
          {isAsking && <AskBeforeLosing onStay={() => setAsking(false)} onLeave={onClose} />}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

/**
 * ما كان التركيز عليه حين فُتحت، فيعود إليه بعد إغلاقها. Radix يعيده إلى زر يعرفه هو، ونوافذنا
 * تُفتح من حال الشاشة بلا زر يعرفه. وما في قائمة منسدلة يختفي معها، فمكانه زر القائمة.
 */
function focusedNow(): HTMLElement | null {
  const focused = typeof document === "undefined" ? null : document.activeElement;
  const menu = focused?.closest("[role=menu]")?.getAttribute("aria-labelledby");
  return menu ? document.getElementById(menu) : focused instanceof HTMLElement ? focused : null;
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
        أكمل الكتابة
      </Button>
    </span>
  </div>
);

/** زر النافذة أسفلها دائماً، وما فوقه ينزلق خلفه: لا يُبحث عنه في آخر قائمة طويلة */
export const DialogEnd = ({ children }: { children: ReactNode }) => (
  <div className="col-span-full flex flex-col gap-4 in-data-dialog:sticky in-data-dialog:-bottom-6 in-data-dialog:z-10 in-data-dialog:-mx-6 in-data-dialog:-mb-6 in-data-dialog:bg-panel in-data-dialog:px-6 in-data-dialog:pt-3 in-data-dialog:pb-6">
    {children}
  </div>
);

/** آخر النموذج: رسالة الخطأ وزرا الحفظ والإلغاء */
export function FormActions({
  disabled = false,
  save,
  label,
  onCancel,
}: {
  disabled?: boolean;
  save: { error: Error | null; isPending: boolean };
  label: string;
  onCancel?: () => void;
}) {
  return (
    <DialogEnd>
      <FormError error={save.error} />
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button variant="secondary" onClick={onCancel}>
            رجوع
          </Button>
        )}
        <Button type="submit" disabled={disabled} busy={save.isPending}>
          {label}
        </Button>
      </div>
    </DialogEnd>
  );
}
