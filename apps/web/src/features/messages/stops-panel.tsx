"use client";

import { STOPPERS } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { More, Panel, Table } from "@/components/ui";
import { DownloadButton } from "@/features/downloads/download-button";
import { formatMoment, formatNumber } from "@/lib/format";
import { messageStopsQuery } from "./queries";

/** كم رقماً لا يريد رسائلنا. كثرتهم تعني أن النصوص تزعج */
export function StopsPanel() {
  const { items = [], total = 0 } = useQuery(messageStopsQuery("")).data ?? {};
  if (total === 0) return null;
  return (
    <Panel>
      <div className="px-5 py-2">
        <More label={`أرقام أوقفت رسائلنا: ${formatNumber(total)}`}>
          <div>
            <DownloadButton name="message-stops" label="نزّل الأرقام" />
          </div>
          <Table head={["الهاتف", "أوقفها", "متى"]}>
            {items.map(({ phone, by, byName, at }) => (
              <tr key={`${phone} ${at}`}>
                <td>
                  <bdi dir="ltr">{phone}</bdi>
                </td>
                <td>{byName ?? STOPPERS[by]}</td>
                <td>{formatMoment(at)}</td>
              </tr>
            ))}
          </Table>
        </More>
      </div>
    </Panel>
  );
}
