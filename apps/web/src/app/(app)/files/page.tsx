"use client";

import { can, EXPORT_LIMITS, EXPORT_STATES, type ExportFile } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Page } from "@/components/page";
import { Badge, ListState, LoadMore, Panel, Row, Rows } from "@/components/ui";
import { ExportRequests } from "@/features/downloads/export-requests";
import { FILE_TONES, FileAction } from "@/features/downloads/file-action";
import { myFilesQuery } from "@/lib/file-queries";
import { formatMoment, formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";

export default function FilesPage() {
  const me = useMe();
  const query = useInfiniteQuery(myFilesQuery);
  const files = query.data?.pages.flatMap(({ items }) => items) ?? [];
  return (
    <Page narrow title="ملفاتي" description="لا يفتحها غيرك">
      {can(me, "exports.approve") && <ExportRequests />}
      <Panel>
        <Rows>
          {files.map((file) => (
            <Row
              key={file.id}
              title={`${file.title}، ${formatMoment(file.createdAt)}`}
              detail={describe(file)}
              aside={
                file.state === "ready" || file.state === "over_limit" ? (
                  <FileAction file={file} />
                ) : (
                  <Badge tone={FILE_TONES[file.state]}>{EXPORT_STATES[file.state]}</Badge>
                )
              }
            />
          ))}
        </Rows>
        <ListState
          query={query}
          empty={files.length === 0}
          emptyText="لا ملفات تنتظرك. الملف القصير ينزل فوراً، والطويل يظهر هنا حتى يجهز."
        />
        <LoadMore query={query} />
      </Panel>
      <p className="text-sm text-muted">
        يبقى الملف {EXPORT_LIMITS.keepDays} أيام ثم يُحذف. كل تنزيل مسجل باسمك.
      </p>
    </Page>
  );
}

const describe = ({ rows, filters, answer, state, expiresAt }: ExportFile): string =>
  [
    rows !== null && `${formatNumber(rows)} سطر`,
    filters,
    state === "over_limit" && "فوق حد اليوم",
    state === "ready" && expiresAt && `يُحذف ${formatMoment(expiresAt)}`,
    answer,
  ]
    .filter(Boolean)
    .join("، ");
