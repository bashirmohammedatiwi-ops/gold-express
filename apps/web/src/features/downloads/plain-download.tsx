"use client";

import { useMutation } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button, Dialog, FormError } from "@/components/ui";
import { FormatCards } from "./format-cards";

/** زر تنزيل البوابات: نوع الملف فقط، والملف يصل الآن */
export function PlainDownload({
  title = "تنزيل",
  label,
  description,
  save,
  disabled = false,
  children,
}: {
  title?: string;
  /** اسم ملف غير ملف الشاشة. بدونه يصير الزر أيقونة على الهاتف */
  label?: string;
  description: string;
  save: (format: string) => Promise<unknown>;
  disabled?: boolean;
  /** ما يُختار قبل التنزيل */
  children?: ReactNode;
}) {
  const [isOpen, setOpen] = useState(false);
  const download = useMutation({ mutationFn: save, onSuccess: () => setOpen(false) });
  return (
    <>
      <Button
        variant="secondary"
        aria-label={label ?? "تنزيل Excel أو PDF"}
        onClick={() => setOpen(true)}
        className={label ? "" : "max-lg:w-11 max-lg:px-0!"}
      >
        <Download aria-hidden className="size-5" />
        <span className={label ? "" : "max-lg:hidden"}>{label ?? "تنزيل"}</span>
      </Button>
      {isOpen && (
        <Dialog title={title} description={description} onClose={() => setOpen(false)}>
          <div className="grid gap-3">
            {children}
            <FormatCards
              busy={download.isPending ? download.variables : null}
              disabled={disabled}
              onPick={(format) => download.mutate(format)}
            />
            <FormError error={download.error} />
          </div>
        </Dialog>
      )}
    </>
  );
}
