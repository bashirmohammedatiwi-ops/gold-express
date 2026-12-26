"use client";

import type { ExportRecord } from "@dahab/shared";
import { counted } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { Button, FormError, LoadMore, Panel, PanelTitle, Row, Rows } from "@/components/ui";
import { api } from "@/lib/api";
import { exportRequestsQuery } from "@/lib/file-queries";
import { formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";

/** موظفون تجاوزوا حد اليوم. الموافقة لهذا الملف وحده، ويظهر عند صاحبه */
export function ExportRequests() {
  const query = useInfiniteQuery(exportRequestsQuery);
  const requests = query.data?.pages.flatMap(({ items }) => items) ?? [];
  if (requests.length === 0) return null;
  return (
    <Panel>
      <PanelTitle>تنزيل ينتظر موافقتك</PanelTitle>
      <Rows>
        {requests.map((request) => (
          <Request key={request.id} request={request} />
        ))}
      </Rows>
      <LoadMore query={query} />
    </Panel>
  );
}

function Request({ request }: { request: ExportRecord }) {
  const { id, userName, roleLabel, place, title } = request;
  const [refusing, setRefusing] = useState(false);
  const approve = useSave(() => api(`/export-requests/${id}/approve`, { method: "POST" }));
  return (
    <Row
      title={`${userName}: ${title}`}
      detail={`${roleLabel}، ${place}. ${whyAsked(request)}`}
      aside={
        <span className="flex flex-wrap justify-end gap-2">
          <Button
            variant="secondary"
            busy={approve.isPending}
            onClick={() => approve.mutate(undefined)}
          >
            وافق
          </Button>
          <Button variant="quiet" onClick={() => setRefusing(true)}>
            ارفض
          </Button>
          <FormError error={approve.error} />
          {refusing && (
            <NoteDialog
              path={`/export-requests/${id}/refuse`}
              title="رفض التنزيل"
              description={`${userName}: ${title}`}
              label="السبب، ويصل إلى الموظف"
              action="ارفضه"
              onClose={() => setRefusing(false)}
            />
          )}
        </span>
      }
    />
  );
}

const whyAsked = ({ rows, usedRows, filters, hasPhones, reason }: ExportRecord): string =>
  [
    rows !== null && counted(rows, "line"),
    `نزّل قبله اليوم ${formatNumber(usedRows ?? 0)}`,
    filters,
    hasPhones && `هواتف كاملة: ${reason}`,
  ]
    .filter(Boolean)
    .join("، ");
