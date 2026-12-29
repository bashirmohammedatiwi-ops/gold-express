"use client";

import {
  can,
  fillText,
  formatClock,
  MESSAGE_FIELDS,
  type MessagesState,
  type MessageTemplate,
  MOMENTS,
  smsParts,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  Badge,
  Button,
  Lines,
  ListState,
  Notice,
  Panel,
  PanelTitle,
  Row,
  Rows,
} from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { costText, MessagesOffNote } from "./phone-state";
import { messagesStateQuery, messageTemplatesQuery } from "./queries";
import { TemplateDialog } from "./template-dialog";

const partsOf = ({ text }: MessageTemplate) => smsParts(fillText(text, MESSAGE_FIELDS));

/** رسالة لكل حال تمر بها الشحنة: أيها يُرسل، وماذا يقرأ الزبون، وكم تكلف */
export function TemplateList() {
  const me = useMe();
  const query = useQuery(messageTemplatesQuery);
  const state = useQuery(messagesStateQuery).data;
  const [editing, setEditing] = useState<MessageTemplate>();
  const templates = query.data ?? [];
  const canWrite = can(me, "messages.manage") && me.scope === "company";
  return (
    <>
      <MessagesOffNote />
      {state && templates.length > 0 && <Estimate templates={templates} state={state} />}
      <Panel>
        <PanelTitle>ماذا يصل الزبون</PanelTitle>
        <ListState query={query} empty={false} emptyText="" />
        <Rows>
          {templates.map((one) => (
            <Row
              key={one.moment}
              title={
                <>
                  {MOMENTS[one.moment].label}{" "}
                  <Badge tone={one.isOn ? "good" : "neutral"}>
                    {one.isOn ? "تُرسل" : "لا تُرسل"}
                  </Badge>
                </>
              }
              detail={
                <>
                  <span className="block text-sm wrap-anywhere">
                    {fillText(one.text, MESSAGE_FIELDS)}
                  </span>
                  <span className="block">{sizeOf(one)}</span>
                </>
              }
              asideBelow
              aside={
                canWrite && (
                  <Button
                    variant="secondary"
                    aria-label={`عدّل رسالة: ${MOMENTS[one.moment].label}`}
                    onClick={() => setEditing(one)}
                  >
                    عدّلها
                  </Button>
                )
              }
            />
          ))}
        </Rows>
      </Panel>
      {editing && (
        <TemplateDialog
          template={editing}
          price={state?.price ?? null}
          onClose={() => setEditing(undefined)}
        />
      )}
    </>
  );
}

const sizeOf = (one: MessageTemplate): string =>
  [
    `أجزاؤها: ${formatNumber(partsOf(one))}`,
    one.monthly !== null && `شحنات بلغتها في 30 يوماً: ${formatNumber(one.monthly)}`,
  ]
    .filter(Boolean)
    .join(" · ");

/** لو كانت تعمل في الشهر الماضي. ما لا نعدّه لا ندّعي أننا حسبناه */
function Estimate({ templates, state }: { templates: MessageTemplate[]; state: MessagesState }) {
  const on = templates.filter(({ isOn }) => isOn);
  const counted = on.filter(({ monthly }) => monthly !== null);
  const messages = counted.reduce((sum, { monthly }) => sum + (monthly ?? 0), 0);
  const parts = counted.reduce((sum, one) => sum + (one.monthly ?? 0) * partsOf(one), 0);
  const uncounted = on.filter(({ monthly }) => monthly === null);
  return (
    <Panel>
      <PanelTitle>كم تكلف؟</PanelTitle>
      <div className="grid gap-3 px-5 pb-5">
        <Lines
          items={[
            ["رسائل آخر 30 يوماً لو كانت تعمل", formatNumber(messages)],
            ["أجزاؤها، وهي ما تحسبه شركة الرسائل", formatNumber(parts)],
            ["الكلفة في الشهر", costText(parts, state.price) ?? "الثمن لم يُكتب بعد"],
            ["ساعات الإرسال", `من ${formatClock(state.from)} إلى ${formatClock(state.until)}`],
          ]}
        />
        {uncounted.length > 0 && (
          <p className="text-muted">
            لا يدخل في الحساب: {uncounted.map(({ moment }) => MOMENTS[moment].label).join("، ")}.
          </p>
        )}
        {state.price === null && (
          <Notice tone="neutral">
            اكتب ثمن الجزء وساعات الإرسال في «أرقام العمل والعطل» تحت «رسائل الهاتف».
          </Notice>
        )}
      </div>
    </Panel>
  );
}
