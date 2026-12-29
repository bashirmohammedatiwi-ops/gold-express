"use client";

import { API_EVENTS, inOrderWords, type KeyLog } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  Button,
  Dot,
  type DotTone,
  FormError,
  ListState,
  Panel,
  Row,
  Rows,
  Strip,
  Toggle,
} from "@/components/ui";
import { formatMoment } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { send } from "../api";
import { PortalPage } from "../shell/page";
import { keyLogQuery } from "./queries";

/** آخر ما جرى بين نظامه ونظامنا، ليعرف مبرمجه أين الخطأ بلا سؤالنا */
export function KeyLogPage({ id }: { id: number }) {
  const query = useQuery(keyLogQuery(id));
  const [side, setSide] = useState<"ours" | "theirs">("ours");
  const resend = useSave((deliveryId: number) =>
    send(`/keys/${id}/deliveries/${deliveryId}/resend`),
  );
  const log = query.data;
  const isEmpty = log?.[side === "ours" ? "deliveries" : "requests"].length === 0;
  return (
    <PortalPage narrow title="سجل الربط" back={{ href: `/link/${id}`, label: "المفتاح" }}>
      <Strip>
        <Toggle pressed={side === "ours"} onChange={() => setSide("ours")}>
          أرسلنا إليه
        </Toggle>
        <Toggle pressed={side === "theirs"} onChange={() => setSide("theirs")}>
          أرسل إلينا
        </Toggle>
      </Strip>
      <FormError error={resend.error} />
      <Panel>
        {log && !isEmpty && (
          <Rows>
            {side === "ours"
              ? log.deliveries.map((one) => (
                  <Row
                    key={one.id}
                    mark={<Dot tone={DELIVERY_TONES[one.status]} />}
                    title={inOrderWords(API_EVENTS[one.type].ar)}
                    detail={[one.number, sentText(one)].filter(Boolean).join("، ")}
                    aside={
                      one.status !== "waiting" && (
                        <Button
                          variant="quiet"
                          disabled={resend.isPending}
                          onClick={() => resend.mutate(one.id)}
                        >
                          أعد إرساله
                        </Button>
                      )
                    }
                  />
                ))
              : log.requests.map((one) => (
                  <Row
                    key={one.id}
                    mark={<Dot tone={one.status < 400 ? "good" : "bad"} />}
                    title={
                      <bdi dir="ltr" className="font-mono text-sm wrap-anywhere">
                        {one.method} {one.path}
                      </bdi>
                    }
                    detail={[
                      one.code ? `رُفض: ${one.code}` : "قُبل",
                      one.note && inOrderWords(one.note),
                      formatMoment(one.at),
                    ]
                      .filter(Boolean)
                      .join("، ")}
                  />
                ))}
          </Rows>
        )}
        <ListState
          query={query}
          empty={isEmpty}
          emptyText={
            side === "ours"
              ? "لم نرسل شيئاً بعد. أضف عنوان الإشعارات ثم اضغط «جرّب الآن»."
              : "لم يصلنا شيء من نظامك بعد."
          }
        />
      </Panel>
    </PortalPage>
  );
}

type Delivery = KeyLog["deliveries"][number];
const DELIVERY_TONES: Record<Delivery["status"], DotTone> = {
  sent: "good",
  failed: "bad",
  waiting: "warn",
};
const sentText = ({ status, at, error, nextAt }: Delivery): string => {
  if (status === "sent") return `وصل ${formatMoment(at)}`;
  if (status === "failed") return `لم يصل: ${error}`;
  return error && nextAt ? `${error}. نعيده ${formatMoment(nextAt)}` : "ينتظر الإرسال";
};
