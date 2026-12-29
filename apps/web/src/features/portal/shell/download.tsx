"use client";

import { useMutation } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useState } from "react";
import { Button, Dialog, FormError } from "@/components/ui";
import { FormatCards } from "@/features/downloads/format-cards";
import { queryString } from "@/lib/api";
import { ownFile } from "../api";
import { useCan } from "../queries";

export interface OwnDownloadProps {
  /** اسم الملف في السيرفر، بعد ‎/api/exports/‎ */
  name: string;
  /** فلاتر الشاشة نفسها، فيخرج في الملف ما يراه */
  filters?: Record<string, string | number | null | undefined>;
}

/** تنزيل ما في الشاشة. لمن فتح له صاحب الحساب التنزيل */
export function OwnDownload({ name, filters = {} }: OwnDownloadProps) {
  const [isOpen, setOpen] = useState(false);
  const save = useMutation({
    mutationFn: (format: string) =>
      ownFile(`/exports/${name}${queryString({ ...filters, format })}`),
    onSuccess: () => setOpen(false),
  });
  if (!useCan("exports.download")) return null;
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
      {isOpen && (
        <Dialog
          title="تنزيل"
          description="كما في الشاشة وفلاترها، لكل الصفحات. يُكتب في الملف اسمك ووقته."
          onClose={() => setOpen(false)}
        >
          <div className="grid gap-3">
            <FormatCards
              busy={save.isPending ? save.variables : null}
              onPick={(format) => save.mutate(format)}
            />
            <FormError error={save.error} />
          </div>
        </Dialog>
      )}
    </>
  );
}
