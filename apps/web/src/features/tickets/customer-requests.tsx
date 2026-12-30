"use client";

import { CUSTOMER_REQUESTS, type CustomerRequest, can, onlyReads } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { Button, Panel, PanelTitle, Row, Rows } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { customerPrivacyQuery } from "@/lib/work-queries";

const EFFECTS: Record<CustomerRequest, string> = {
  hide_address: "من تعامل معه سابقاً يبقى عنوانه عنده، ولا يُعرض لغيره.",
  show_address: "يعود اقتراح عنوانه للتجار.",
  restart_score: "ما قبل اليوم لا يدخل في درجته، ولا رجوع عن هذا. لرقم انتقل إلى شخص آخر.",
  exclude_result: "تبقى الشحنة كما هي، ونتيجتها لا تُحسب له ولا عليه.",
  include_result: "تعود نتيجة الشحنة إلى درجته.",
};

/** ما يطلبه الزبون عن بياناته وتقييمه. في تذكرته وحدها */
export function CustomerRequests({ ticketId }: { ticketId: number }) {
  const me = useMe();
  const scope = useTicketScope();
  const enabled = !!scope && can(me, "tickets.work") && !onlyReads(me);
  const base = customerPrivacyQuery(ticketId);
  const query = useQuery({ ...base, queryKey: [...base.queryKey, scope], enabled });
  const [asked, setAsked] = useState<CustomerRequest>();
  if (!enabled || !query.isSuccess) return null;
  const { hidesAddress, scoreFrom, isExcluded, requests } = query.data;
  const now = [
    hidesAddress && "عنوانه مخفي عن تاجر جديد عليه",
    scoreFrom && `يُحسب تقييمه من ${formatDate(scoreFrom)}`,
    isExcluded && "هذه الشحنة خارج تقييمه",
  ].filter(Boolean);
  // أُغلقت التذكرة ولم يطلب شيئاً: لا بطاقة تقول إن لا شيء هنا
  if (now.length === 0 && requests.length === 0) return null;
  return (
    <Panel>
      <PanelTitle>بيانات الزبون وتقييمه</PanelTitle>
      <p className="px-5 pb-3 text-muted">
        {now.length > 0 ? `${now.join("، ")}.` : "كما هي، بلا طلب سابق منه."}
      </p>
      {requests.length > 0 && (
        <Rows>
          {requests.map((request) => (
            <Row
              key={request}
              title={CUSTOMER_REQUESTS[request]}
              detail={EFFECTS[request]}
              aside={
                <Button
                  variant="quiet"
                  aria-label={CUSTOMER_REQUESTS[request]}
                  onClick={() => setAsked(request)}
                >
                  نفّذه
                </Button>
              }
            />
          ))}
        </Rows>
      )}
      {asked && requests.includes(asked) && (
        <NoteDialog
          path={`/tickets/${ticketId}/customer-card`}
          body={{ request: asked }}
          title={CUSTOMER_REQUESTS[asked]}
          description={EFFECTS[asked]}
          label="لماذا؟ وكيف تأكدت أن الرقم له؟"
          action="نفّذ طلبه"
          onClose={() => setAsked(undefined)}
        />
      )}
    </Panel>
  );
}
