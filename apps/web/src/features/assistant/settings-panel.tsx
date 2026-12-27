"use client";

import {
  ASKED_KINDS,
  type AskedKind,
  type AssistantSettings,
  CHANGES,
  type TicketTopic,
  topicOf,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  Badge,
  CheckGroup,
  FormActions,
  fieldErrors,
  Lines,
  More,
  Notice,
  Panel,
  PanelTitle,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { assistantSettingsQuery, useSave } from "@/lib/queries";

/** حد المساعد وما يُسمح له به. تُضبط قبل تشغيله */
export function AssistantSettingsPanel() {
  const { data } = useQuery(assistantSettingsQuery);
  if (!data) return null;
  const { capUsd, stoppedKinds, automaticTopics } = data;
  return (
    <SettingsForm key={JSON.stringify({ capUsd, stoppedKinds, automaticTopics })} settings={data} />
  );
}

const connectionOf = ({ isConnected, isRehearsal }: AssistantSettings) => {
  if (!isConnected) return <Badge tone="warn">لا حساب له بعد</Badge>;
  return isRehearsal ? <Badge tone="warn">ردود تدريب</Badge> : <Badge tone="good">متصل</Badge>;
};
const dollars = (amount: number): string => `${formatNumber(Math.ceil(amount))} دولار`;

function SettingsForm({ settings }: { settings: AssistantSettings }) {
  const { month, topics } = settings;
  const [stoppedKinds, setStopped] = useState<AskedKind[]>(settings.stoppedKinds);
  const [automaticTopics, setAutomatic] = useState<TicketTopic[]>(settings.automaticTopics);
  const save = useSave((body: object) => api("/assistant/settings", { method: "PUT", body }));
  const errors = fieldErrors(save.error);
  const ready = topics.filter(
    ({ topic, mayAutomate }) => mayAutomate || settings.automaticTopics.includes(topic),
  );
  return (
    <Panel>
      <PanelTitle aside={connectionOf(settings)}>المساعد الذكي: حده وما يفعله</PanelTitle>
      <form
        className="grid gap-4 p-5"
        onSubmit={(event) =>
          save.mutate({ capUsd: Number(formObject(event).capUsd), stoppedKinds, automaticTopics })
        }
      >
        {month.isNearCap && (
          <Notice tone="warn">
            قارب حد الشهر. إذا بلغه يتوقف حتى الشهر التالي، ويكمل التجار من النموذج العادي.
          </Notice>
        )}
        <Lines
          items={[
            ["صُرف هذا الشهر", `${dollars(month.spentUsd)} من ${dollars(settings.capUsd)}`],
            ["رسائل التجار", formatNumber(month.chats)],
            ["تذاكر قرأها", formatNumber(month.tickets)],
          ]}
        />
        <TextField
          label="أعلى مبلغ في الشهر، بالدولار"
          name="capUsd"
          type="number"
          min={0}
          defaultValue={settings.capUsd}
          required
          error={errors.capUsd}
        />
        <More label="تغييرات لا يجهزها">
          <CheckGroup
            title="يفتح للتاجر نموذجها العادي بدلاً منها"
            options={ASKED_KINDS.map((kind) => [kind, CHANGES[kind]])}
            chosen={stoppedKinds}
            onChange={setStopped}
            error={errors.stoppedKinds}
          />
        </More>
        <More label="ردود يرسلها بلا موظف">
          <p className="text-muted">
            جواب «أين الشحنة» وموعد المال من أرقام النظام، فيرسله من أول يوم. غيرهما يُفتح هنا بعد أن
            يرسل الموظفون 95 من آخر 100 اقتراح كما هي، ويعود اقتراحاً وحده إذا نزلت عن 90.
          </p>
          {topics.length > 0 && (
            <Lines
              items={topics.map(({ topic, agreed, total }) => [
                topicOf(topic).label,
                `${formatNumber(agreed)} من ${formatNumber(total)}`,
              ])}
            />
          )}
          {ready.length > 0 && (
            <CheckGroup
              title="يرسلها وحده"
              options={ready.map(({ topic }) => [topic, topicOf(topic).label])}
              chosen={automaticTopics}
              onChange={setAutomatic}
              error={errors.automaticTopics}
            />
          )}
        </More>
        <FormActions save={save} label="احفظ" />
      </form>
    </Panel>
  );
}
