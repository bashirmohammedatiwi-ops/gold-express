"use client";

import type { AssistantReview } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { Page } from "@/components/page";
import { Button, FormError, ListState, Panel, WorkPanel } from "@/components/ui";
import { api } from "@/lib/api";
import { formatMoment, formatNumber } from "@/lib/format";
import { assistantReviewsQuery, useSave } from "@/lib/queries";

const BACK = { href: "/tickets", label: "رجوع إلى تذاكر الدعم" };

/** عينة الأسبوع واحدة بعد واحدة: هل فهم المساعد وأجاب صحيحاً؟ */
export function WeeklyReview() {
  const query = useQuery(assistantReviewsQuery);
  const { data } = query;
  const next = data?.items[0];
  return (
    <Page
      narrow
      title="مراجعة المساعد"
      description={
        data &&
        [
          `باقي ${formatNumber(data.items.length)} من عينة هذا الأسبوع`,
          data.reviewed > 0 &&
            `وفي ${formatNumber(data.wrong)} من ${formatNumber(data.reviewed)} خطأ`,
        ]
          .filter(Boolean)
          .join("، ")
      }
      back={BACK}
    >
      {next ? (
        <Reviewed key={`${next.kind}-${next.id}`} item={next} />
      ) : (
        <Panel>
          <ListState query={query} empty emptyText="راجعت عينة هذا الأسبوع كلها." />
        </Panel>
      )}
    </Page>
  );
}

function Reviewed({ item }: { item: AssistantReview }) {
  const { kind, id, at, merchantName, lines } = item;
  const [isWrong, setWrong] = useState(false);
  const save = useSave(() =>
    api("/assistant/reviews", { method: "POST", body: { kind, id, isRight: true, note: null } }),
  );
  return (
    <WorkPanel
      actions={
        <>
          {/* الجوابان متساويان، فلا يُدفع المراجع إلى «صحيح» */}
          <Button
            variant="secondary"
            size="main"
            busy={save.isPending}
            onClick={() => save.mutate(undefined)}
          >
            صحيح
          </Button>
          <Button variant="secondary" size="main" onClick={() => setWrong(true)}>
            فيه خطأ
          </Button>
        </>
      }
    >
      <p>
        <b className="text-xl">{merchantName ?? "زبون"}</b>
        <span className="block text-muted">
          {kind === "chat" ? "محادثة في التطبيق" : `التذكرة ${id}`}، {formatMoment(at)}
        </span>
      </p>
      <ol aria-label="ما قيل" className="grid gap-3">
        {lines.map(({ isAssistant, text }, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: كلام مضى لا يتغير ترتيبه
          <li key={index} className="wrap-anywhere">
            <b className="block text-sm text-muted">{isAssistant ? "المساعد" : "صاحب الطلب"}</b>
            {text}
          </li>
        ))}
      </ol>
      <FormError error={save.error} />
      {isWrong && (
        <NoteDialog
          path="/assistant/reviews"
          body={{ kind, id, isRight: false }}
          title="فيه خطأ"
          description="يُضاف إلى أمثلة المساعد حتى لا يتكرر."
          label="ماذا كان يجب أن يفعل؟"
          action="احفظ"
          onClose={() => setWrong(false)}
        />
      )}
    </WorkPanel>
  );
}
