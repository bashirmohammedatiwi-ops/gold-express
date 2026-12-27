"use client";

import { can, EXPORT_LIMITS } from "@dahab/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import {
  Button,
  CheckLine,
  Dialog,
  FormError,
  fieldErrors,
  TextField,
  textLink,
} from "@/components/ui";
import { queryString } from "@/lib/api";
import { downloadFile } from "@/lib/download";
import { myFilesQuery } from "@/lib/file-queries";
import { formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { QueuedFile } from "./queued-file";

const FORMATS = [
  { format: "xlsx", label: "Excel", hint: "كل الأعمدة، للحساب والفرز", icon: FileSpreadsheet },
  { format: "pdf", label: "PDF", hint: "للطباعة والإرسال", icon: FileText },
] as const;

export interface DownloadProps {
  /** اسم الملف في السيرفر، بعد ‎/api/exports/‎ */
  name: string;
  /** فلاتر الشاشة نفسها، فيخرج في الملف ما يراه المستخدم */
  filters?: Record<string, string | number | null | undefined>;
  /** فيها هواتف زبائن، ومن له الصلاحية يستطيع طلبها كاملة */
  hasPhones?: boolean;
  /** اسمه إذا كان في الشاشة ملف غير ملفها */
  label?: string;
}

/** زر التنزيل الواحد، في المكان نفسه من كل شاشة */
export function DownloadButton({ name, filters = {}, hasPhones = false, label }: DownloadProps) {
  const [open, setOpen] = useState(false);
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
      {open && (
        <DownloadDialog
          name={name}
          filters={filters}
          hasPhones={hasPhones}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function DownloadDialog({
  name,
  filters,
  hasPhones,
  onClose,
}: Required<Omit<DownloadProps, "label">> & { onClose: () => void }) {
  const me = useMe();
  const client = useQueryClient();
  const [queuedId, setQueuedId] = useState<number>();
  const [showsPhones, setShowsPhones] = useState(false);
  const [phonesFor, setPhonesFor] = useState("");
  const save = useMutation({
    mutationFn: (format: string) =>
      downloadFile(
        `/exports/${name}${queryString({ ...filters, format, ...(showsPhones && { phonesFor }) })}`,
      ),
    onSuccess: async (fileId) => {
      if (fileId === null) return onClose();
      await client.invalidateQueries({ queryKey: myFilesQuery.queryKey });
      setQueuedId(fileId);
    },
  });
  if (queuedId !== undefined) {
    return (
      <Dialog title="تنزيل" onClose={onClose}>
        <QueuedFile id={queuedId} />
      </Dialog>
    );
  }
  return (
    <Dialog
      title="تنزيل"
      description="كما في الشاشة وفلاترها، لكل الصفحات. يُكتب في الملف اسمك ووقت البيانات."
      onClose={onClose}
    >
      <div className="grid gap-3">
        {hasPhones && can(me, "exports.phones") && (
          <>
            <CheckLine checked={showsPhones} onChange={setShowsPhones}>
              هواتف الزبائن كاملة. يصل إلى المدقق، وحدّه {formatNumber(EXPORT_LIMITS.dayPhoneRows)}{" "}
              سطر في اليوم
            </CheckLine>
            {showsPhones && (
              <TextField
                label="لماذا تحتاجها كاملة؟"
                value={phonesFor}
                onChange={(event) => setPhonesFor(event.target.value)}
                error={fieldErrors(save.error).phonesFor}
              />
            )}
          </>
        )}
        {FORMATS.map(({ format, label, hint, icon: Icon }) => (
          <button
            key={format}
            type="button"
            disabled={save.isPending || (showsPhones && phonesFor.trim() === "")}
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
        <Link href="/files" className={clsx(textLink, "justify-self-center")}>
          ملفاتي
        </Link>
      </div>
    </Dialog>
  );
}
