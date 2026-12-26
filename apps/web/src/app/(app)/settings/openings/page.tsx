"use client";

import { can, OPENING_STATUS_LABELS, type OpeningStatus } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  Badge,
  Button,
  ListState,
  OpenLink,
  Panel,
  PanelTitle,
  Table,
  type Tone,
} from "@/components/ui";
import { StartDialog } from "@/features/openings/start-dialog";
import { formatDate, formatMoment } from "@/lib/format";
import { openingsQuery } from "@/lib/opening-queries";
import { useMe } from "@/lib/queries";

const TONES: Record<OpeningStatus, Tone> = {
  draft: "warn",
  signed: "brand",
  approved: "good",
  cancelled: "neutral",
};

/** الفروع التي انتقلت من النظام القديم، والتي تنتقل الآن */
export default function OpeningsPage() {
  const me = useMe();
  const query = useQuery(openingsQuery);
  const [starting, setStarting] = useState(false);
  const { data: openings = [] } = query;
  const mayStart = can(me, "openings.prepare") || can(me, "openings.approve");
  return (
    <Panel>
      <PanelTitle
        aside={mayStart && <Button onClick={() => setStarting(true)}>ابدأ نقل فرع</Button>}
      >
        نقل الفروع من النظام القديم
      </PanelTitle>
      {openings.length > 0 && (
        <Table head={["الفرع", "الحالة", "بدأ", "انتقل", ""]}>
          {openings.map(({ id, branchName, status, createdAt, approvedAt }) => (
            <tr key={id}>
              <td className="font-semibold">{branchName}</td>
              <td>
                <Badge tone={TONES[status]}>{OPENING_STATUS_LABELS[status]}</Badge>
              </td>
              <td>{formatDate(createdAt)}</td>
              <td>{approvedAt ? formatMoment(approvedAt) : "لم ينتقل"}</td>
              <td className="text-end">
                <OpenLink href={`/openings/${id}`} label={`فتح نقل ${branchName}`} />
              </td>
            </tr>
          ))}
        </Table>
      )}
      <ListState query={query} empty={openings.length === 0} emptyText="لم يبدأ نقل أي فرع." />
      {starting && <StartDialog onClose={() => setStarting(false)} />}
    </Panel>
  );
}
