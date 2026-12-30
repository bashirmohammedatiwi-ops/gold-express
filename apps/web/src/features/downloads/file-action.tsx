"use client";

import { type ExportFile, type ExportState, onlyReads, type Scope } from "@dahab/shared";
import { Button, FormError, type Tone } from "@/components/ui";
import { api } from "@/lib/api";
import { downloadFile } from "@/lib/download";
import { useMe, useSave } from "@/lib/queries";

export const FILE_TONES: Record<ExportState, Tone> = {
  done: "good",
  preparing: "warn",
  ready: "good",
  failed: "bad",
  over_limit: "warn",
  asked: "warn",
  refused: "bad",
  expired: "neutral",
};
export const APPROVERS: Record<Scope, string> = {
  branch: "مدير فرعك",
  region: "مدير إقليمك",
  company: "الإدارة العامة",
};

/** ما يستطيع صاحب الملف فعله الآن: يفتحه إذا جهز، أو يطلب الموافقة إذا تجاوز الحد */
export function FileAction({ file, main = false }: { file: ExportFile; main?: boolean }) {
  const reads = onlyReads(useMe());
  const save = useSave(async () => {
    if (file.state === "ready") await downloadFile(`/export-files/${file.id}/content`);
    else await api(`/export-files/${file.id}/ask`, { method: "POST" });
  });
  if (file.state !== "ready" && (file.state !== "over_limit" || reads)) return null;
  return (
    <>
      <Button
        variant={main ? "gold" : "secondary"}
        busy={save.isPending}
        onClick={() => save.mutate(undefined)}
      >
        {file.state === "ready" ? "افتح" : "اطلب الموافقة"}
      </Button>
      <FormError error={save.error} />
    </>
  );
}
