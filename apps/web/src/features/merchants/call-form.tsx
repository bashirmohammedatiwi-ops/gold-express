"use client";

import { CALL_ANSWERS, type CallAnswer } from "@dahab/shared";
import { useState } from "react";
import { Button, FormError, fieldErrors, TextArea } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";

export type AnswerTexts = Record<CallAnswer, { label: string; outcome: string; action: string }>;
const VARIANTS = { confirmed: "gold", denied: "danger", no_answer: "primary" } as const;

/** ماذا قال التاجر في المكالمة. لا جواب محدداً مسبقاً، والزر يتبع الجواب */
export function CallForm({ path, texts }: { path: string; texts: AnswerTexts }) {
  const [answer, setAnswer] = useState<CallAnswer>();
  const save = useSave((body: object) => api(path, { method: "POST", body }));
  return (
    <form
      onSubmit={(event) => save.mutate({ answer, ...formObject(event) })}
      className="grid gap-4"
    >
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-lg font-bold">ماذا قال في المكالمة؟</legend>
        {CALL_ANSWERS.map((one) => (
          <label
            key={one}
            className="flex min-h-13 items-center gap-3 rounded-control border border-line bg-sand px-4 py-2.5 has-checked:border-brand has-checked:bg-brand-tint"
          >
            <input
              type="radio"
              name="answer"
              value={one}
              required
              checked={answer === one}
              onChange={() => setAnswer(one)}
              className="size-5 shrink-0 accent-brand"
            />
            <span>
              <span className="block font-semibold">{texts[one].label}</span>
              <span className="block text-xs text-muted">{texts[one].outcome}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {answer && answer !== "no_answer" && (
        <TextArea
          label="اكتب ما قاله بكلماته"
          name="note"
          required
          error={fieldErrors(save.error).note}
        />
      )}
      <FormError error={save.error} />
      {answer && (
        <Button type="submit" variant={VARIANTS[answer]} busy={save.isPending}>
          {texts[answer].action}
        </Button>
      )}
    </form>
  );
}
