"use client";

import { OPENING_FILE_LABELS, type OpeningFileKind, openingTemplate } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Dialog, ListState, LoadMore, Notice } from "@/components/ui";
import { DownloadButton } from "@/features/downloads/download-button";
import { openingRowsQuery, type RowsShown } from "@/lib/opening-queries";

const TITLES: Record<RowsShown, string> = {
  refused: "أسطر مرفوضة",
  missing: "لم تُمسح بعد",
  repriced: "أجرتها غير سعر التاجر الجديد",
};
/** ما يكفي ليُعرف السطر في ملفه. كل الأعمدة في ملف التنزيل */
const CELLS = 4;

/** أسطر من ملف تحتاج عملاً، بأرقامها فيه */
export function RowsDialog({
  id,
  kind,
  only,
  onClose,
}: {
  id: number;
  kind: OpeningFileKind;
  only: RowsShown;
  onClose: () => void;
}) {
  const query = useInfiniteQuery(openingRowsQuery(id, kind, only));
  const rows = query.data?.pages.flat() ?? [];
  const { headers } = openingTemplate(kind);
  return (
    <Dialog title={TITLES[only]} description={OPENING_FILE_LABELS[kind]} onClose={onClose}>
      {only === "refused" && (
        <Notice tone="neutral">صحّحها في الملف نفسه، ثم ارفعه كاملاً من جديد.</Notice>
      )}
      <ul className="divide-y divide-line">
        {rows.map(({ line, cells, problem }) => (
          <li key={line} className="py-3">
            <span className="block font-semibold">
              السطر {line}
              {problem && <span className="text-bad">: {problem}</span>}
            </span>
            <span className="text-xs text-muted wrap-anywhere">
              {cells
                .slice(0, CELLS)
                .flatMap((cell, i) => (cell ? [`${headers[i]}: ${cell}`] : []))
                .join("، ")}
            </span>
          </li>
        ))}
      </ul>
      <ListState query={query} empty={rows.length === 0} emptyText="لا يوجد شيء الآن." />
      <LoadMore query={query} />
      <div className="flex justify-end pt-3">
        <DownloadButton
          name="opening-rows"
          filters={{ id, kind, only }}
          hasPhones={kind === "shipments"}
        />
      </div>
    </Dialog>
  );
}
