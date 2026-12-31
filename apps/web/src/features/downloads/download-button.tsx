"use client";

import { can, EXPORT_LIMITS } from "@dahab/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Download } from "lucide-react";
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
import { FormatCards } from "./format-cards";
import { QueuedFile } from "./queued-file";

export interface DownloadProps {
  /** اسم الملف في السيرفر، بعد ‎/api/exports/‎ */
  name: string;
  /** فلاتر الشاشة نفسها، فيخرج في الملف ما يراه المستخدم */
  filters?: Record<string, string | number | null | undefined>;
  /** فيها هواتف زبائن، ومن له الصلاحية يستطيع طلبها كاملة */
  hasPhones?: boolean;
  /** ورقة تُضاف إلى الملف لمن يختارها */
  more?: { filter: string; label: string };
  /** اسمه إذا كان في الشاشة ملف غير ملفها */
  label?: string;
}

/** زر التنزيل الواحد، في المكان نفسه من كل شاشة */
export function DownloadButton({
  name,
  filters = {},
  hasPhones = false,
  more,
  label,
}: DownloadProps) {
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
          more={more}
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
  more,
  onClose,
}: Required<Pick<DownloadProps, "name" | "filters" | "hasPhones">> &
  Pick<DownloadProps, "more"> & { onClose: () => void }) {
  const me = useMe();
  const client = useQueryClient();
  const [queuedId, setQueuedId] = useState<number>();
  const [showsPhones, setShowsPhones] = useState(false);
  const [phonesFor, setPhonesFor] = useState("");
  const [addsMore, setAddsMore] = useState(false);
  const save = useMutation({
    mutationFn: (format: string) =>
      downloadFile(
        `/exports/${name}${queryString({
          ...filters,
          ...(more && addsMore && { [more.filter]: "true" }),
          ...(showsPhones && { phonesFor }),
          format,
        })}`,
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
        {name === "users" && (
          <p className="rounded-control bg-sand p-3 text-sm">
            يتضمن الملف أرقام هواتف الموظفين كاملة. شاركه فقط مع المخوّلين بالاطلاع عليها.
          </p>
        )}
        {more && (
          <CheckLine checked={addsMore} onChange={setAddsMore}>
            {more.label}
          </CheckLine>
        )}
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
        <FormatCards
          busy={save.isPending ? save.variables : null}
          disabled={showsPhones && phonesFor.trim() === ""}
          onPick={(format) => save.mutate(format)}
        />
        <FormError error={save.error} />
        <Link href="/files" className={clsx(textLink, "justify-self-center")}>
          ملفاتي
        </Link>
      </div>
    </Dialog>
  );
}
