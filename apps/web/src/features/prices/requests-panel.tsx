"use client";

import { useState } from "react";
import { DecisionDialog } from "@/components/decision-dialog";
import { Button, Panel, PanelTitle, Table } from "@/components/ui";
import { formatNumber } from "@/lib/format";

interface Request {
  id: number;
  name: string;
  amount: number;
  /** ما يحتاجه القارئ ليقارن: من متى يسري، أو كم الرقم الآن */
  detail: string;
  description: string;
  preparedByName: string;
  /** من طلبه يسحبه ولا يوافق عليه */
  isMine: boolean;
}

interface Props {
  title: string;
  /** القرار على `${path}/:id/decision` */
  path: string;
  subject: string;
  effect: string;
  canDecide: boolean;
  requests: Request[];
}

/** أرقام طلبها شخص من الإدارة العامة ولا تسري حتى يوافق عليها شخص غيره. تختفي إذا لم ينتظر شيء */
export function RequestsPanel({ title, path, subject, effect, canDecide, requests }: Props) {
  const [open, setOpen] = useState<{ request: Request; approve: boolean }>();
  if (requests.length === 0) return null;
  return (
    <Panel>
      <PanelTitle>{title}</PanelTitle>
      <Table head={["المطلوب", "الوجهة", "للمقارنة", "طلبه", ...(canDecide ? ["القرار"] : [])]}>
        {requests.map((request) => (
          <tr key={request.id}>
            <td className="font-semibold tabular-nums">{formatNumber(request.amount)}</td>
            <td>{request.name}</td>
            <td>{request.detail}</td>
            <td>{request.preparedByName}</td>
            {canDecide && (
              <td className="py-1.5!">
                <div className="flex gap-2">
                  {!request.isMine && (
                    <Button onClick={() => setOpen({ request, approve: true })}>موافقة</Button>
                  )}
                  <Button variant="secondary" onClick={() => setOpen({ request, approve: false })}>
                    {request.isMine ? "سحب" : "رفض"}
                  </Button>
                </div>
              </td>
            )}
          </tr>
        ))}
      </Table>
      {open && (
        <DecisionDialog
          path={`${path}/${open.request.id}/decision`}
          subject={subject}
          description={open.request.description}
          effect={effect}
          approve={open.approve}
          onClose={() => setOpen(undefined)}
        />
      )}
    </Panel>
  );
}
