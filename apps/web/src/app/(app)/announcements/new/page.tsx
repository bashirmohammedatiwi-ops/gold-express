"use client";

import type { AnnouncementBody } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Page } from "@/components/page";
import {
  Button,
  CheckLine,
  FormError,
  fieldErrors,
  Panel,
  PanelTitle,
  TextArea,
  TextField,
} from "@/components/ui";
import { AudienceFields, audienceOf, NO_AUDIENCE } from "@/features/messages/audience-fields";
import { PhoneBubble } from "@/features/messages/phone-bubble";
import { areMessagesOn } from "@/features/messages/phone-state";
import { messagesStateQuery } from "@/features/messages/queries";
import { ReachNote } from "@/features/messages/reach-note";
import { api } from "@/lib/api";
import { useSave } from "@/lib/queries";

/** يكتب الخبر، ويختار لمن، ويرى كم هم، ثم يوافق عليه زميل فيخرج */
export default function NewAnnouncementPage() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [draft, setDraft] = useState(NO_AUDIENCE);
  const [byPhone, setByPhone] = useState(false);
  const state = useQuery(messagesStateQuery).data;
  const save = useSave((body: AnnouncementBody) => api("/announcements", { method: "POST", body }));
  const errors = fieldErrors(save.error);
  const audience = { ...audienceOf(draft), byPhone };
  const isMissing = draft.who === "named" && draft.named.length === 0;
  return (
    <Page
      narrow
      title="إعلان جديد للتجار"
      back={{ href: "/announcements", label: "رجوع إلى الإعلانات" }}
      description="لا يخرج قبل أن يوافق عليه زميل"
      search={false}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(
            { ...audience, title, text },
            { onSuccess: () => router.push("/announcements") },
          );
        }}
        className="flex flex-col gap-4.5"
      >
        <Panel>
          <PanelTitle>الخبر</PanelTitle>
          <div className="grid gap-4 p-5">
            <TextField
              label="العنوان"
              required
              minLength={3}
              maxLength={80}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="دوامنا في العيد"
              error={errors.title}
            />
            <TextArea
              label="النص"
              rows={4}
              required
              minLength={3}
              maxLength={500}
              value={text}
              onChange={(event) => setText(event.target.value)}
              hint="ما حدث، ومن متى، وماذا يفعل التاجر"
              error={errors.text}
            />
            {title && text && <PhoneBubble title={title} text={text} note="كما يراه التاجر" />}
          </div>
        </Panel>
        <Panel>
          <PanelTitle>لمن</PanelTitle>
          <div className="grid gap-4 p-5">
            <AudienceFields draft={draft} onChange={setDraft} error={errors.audience} />
            {areMessagesOn(state) ? (
              <CheckLine checked={byPhone} onChange={setByPhone}>
                وأرسله رسالة إلى هواتف أصحاب الحسابات أيضاً
              </CheckLine>
            ) : (
              state && (
                <p className="text-muted">
                  يصل التطبيق والبوابة. رسائل الهاتف مطفأة، فلا يخرج منه شيء إليها.
                </p>
              )
            )}
            {isMissing ? (
              <p className="text-muted">اختر أول تاجر ليظهر كم سيصلهم.</p>
            ) : (
              <ReachNote
                audience={audience}
                sms={`${title}\n${text}`}
                price={state?.price ?? null}
              />
            )}
          </div>
        </Panel>
        <FormError error={save.error} />
        <Button
          type="submit"
          variant="gold"
          size="main"
          busy={save.isPending}
          disabled={isMissing}
          className="sm:self-start"
        >
          أرسله للموافقة
        </Button>
      </form>
    </Page>
  );
}
