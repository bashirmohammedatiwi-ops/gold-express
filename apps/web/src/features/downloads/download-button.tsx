"use client";

import { useMutation } from "@tanstack/react-query";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { useState } from "react";
import { Button, Dialog, FormError } from "@/components/ui";
import { queryString } from "@/lib/api";
import { downloadFile } from "@/lib/download";

const FORMATS = [
  { format: "xlsx", label: "Excel", hint: "كل الأعمدة، للحساب والفرز", icon: FileSpreadsheet },
  { format: "pdf", label: "PDF", hint: "للطباعة والإرسال", icon: FileText },
] as const;

export interface DownloadProps {
  /** اسم الملف في السيرفر، بعد ‎/api/exports/‎ */
  name: string;
  /** فلاتر الشاشة نفسها، فيخرج في الملف ما يراه المستخدم */
  filters?: Record<string, string | number | null | undefined>;
}

/** زر التنزيل الواحد، في المكان نفسه من كل شاشة */
export function DownloadButton({ name, filters = {} }: DownloadProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="secondary"
        aria-label="تنزيل Excel أو PDF"
        onClick={() => setOpen(true)}
        className="max-lg:w-11 max-lg:px-0!"
      >
        <Download aria-hidden className="size-5" />
        <span className="max-lg:hidden">تنزيل</span>
      </Button>
      {open && <DownloadDialog name={name} filters={filters} onClose={() => setOpen(false)} />}
    </>
  );
}

function DownloadDialog({
  name,
  filters,
  onClose,
}: Required<DownloadProps> & { onClose: () => void }) {
  const save = useMutation({
    mutationFn: (format: string) =>
      downloadFile(`/exports/${name}${queryString({ ...filters, format })}`),
    onSuccess: onClose,
  });
  return (
    <Dialog
      title="تنزيل"
      description="كما في الشاشة وفلاترها، لكل الصفحات. يُكتب في الملف اسمك ووقت البيانات."
      onClose={onClose}
    >
      <div className="grid gap-3">
        {FORMATS.map(({ format, label, hint, icon: Icon }) => (
          <button
            key={format}
            type="button"
            disabled={save.isPending}
            onClick={() => save.mutate(format)}
            className="card flex min-h-20 items-center gap-4 px-4 text-start hover:border-link disabled:opacity-55"
          >
            <span className="grid size-12 shrink-0 place-items-center diamond bg-brand text-white">
              <Icon aria-hidden className="size-5.5" />
            </span>
            <span>
              <span className="block text-lg font-bold">{label}</span>
              <span className="text-muted">
                {save.isPending && save.variables === format ? "نجهّز الملف…" : hint}
              </span>
            </span>
          </button>
        ))}
        <FormError error={save.error} />
      </div>
    </Dialog>
  );
}
