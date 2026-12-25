"use client";

import { X } from "lucide-react";
import { Dialog as RadixDialog } from "radix-ui";
import type { ReactNode } from "react";
import { Button } from "./button";
import { FormError } from "./feedback";

export function Dialog({
  title,
  description,
  onClose,
  dismissable = true,
  children,
}: {
  title: string;
  description?: string;
  onClose: () => void;
  /** false للمعلومات التي تظهر مرة واحدة، حتى لا تضيع بضغطة خارج النافذة */
  dismissable?: boolean;
  children: ReactNode;
}) {
  const keepOpen = (event: Event) => {
    if (!dismissable) event.preventDefault();
  };
  return (
    <RadixDialog.Root open onOpenChange={(open) => !open && onClose()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 bg-[#0a0d29]/60" />
        <RadixDialog.Content
          onInteractOutside={keepOpen}
          onEscapeKeyDown={keepOpen}
          {...(description ? {} : { "aria-describedby": undefined })}
          className="fixed inset-x-4 top-1/2 z-50 mx-auto max-h-[calc(100dvh-2rem)] max-w-lg -translate-y-1/2 overflow-y-auto rounded-panel bg-panel p-6 text-ink"
        >
          <div className="mb-5 flex items-start justify-between gap-4">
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
          {children}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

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
    <div className="col-span-full flex flex-col gap-4">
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
