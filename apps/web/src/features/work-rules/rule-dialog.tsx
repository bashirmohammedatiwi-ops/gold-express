"use client";

import {
  can,
  ruleChoices,
  ruleValue,
  ruleWords,
  WORK_RULES,
  type WorkRule,
  type WorkRulesView,
} from "@dahab/shared";
import Link from "next/link";
import { useState } from "react";
import {
  Button,
  Dialog,
  FormActions,
  fieldErrors,
  Notice,
  SelectField,
  TextField,
  textLink,
} from "@/components/ui";
import { api, queryString } from "@/lib/api";
import { useMe, useSave } from "@/lib/queries";
import { changeLine, Sentence } from "./rule-sentence";

interface Props {
  code: WorkRule;
  branchId: number | null;
  view: WorkRulesView;
  onClose: () => void;
  onSaved: () => void;
}
/** null يعيده إلى رقم الشركة، أو إلى الرقم الأولي */
type Next = number | null;

/** رقم واحد: يكتبه ويقرأ الجملة به، والخطر منه يُسأل عنه قبل أن يُحفظ */
export function RuleDialog({ code, branchId, view, onClose, onSaved }: Props) {
  const own = view.own.rules[code] ?? null;
  const fallback = view.defaults[code];
  const { danger } = ruleWords(code);
  const [asked, setAsked] = useState<{ next: Next } | null>(null);
  const save = useSave((value: Next) =>
    api("/work-rules", { method: "PATCH", body: { branchId, code, value, was: own } }),
  );
  const send = (next: Next) => save.mutate(next, { onSuccess: onSaved });
  const choose = (next: Next) => {
    const isSame = (next ?? fallback) === view.rules[code];
    if (danger && !isSame) setAsked({ next });
    else send(next);
  };
  return (
    <Dialog
      title={WORK_RULES[code].label}
      description={
        branchId === null
          ? "للشركة كلها. الفرع الذي له رقم خاص به لا يتغير."
          : "لهذا الفرع وحده. بقية الفروع لا تتغير."
      }
      onClose={onClose}
    >
      {asked ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            send(asked.next);
          }}
          className="grid gap-4"
        >
          <p className="text-lg">
            من <b>{ruleValue(code, view.rules[code])}</b> إلى{" "}
            <b>{ruleValue(code, asked.next ?? fallback)}</b>
          </p>
          <Notice tone="warn">{danger}</Notice>
          <FormActions
            save={save}
            label="نعم، غيّره"
            onCancel={() => {
              save.reset();
              setAsked(null);
            }}
          />
        </form>
      ) : (
        <Change code={code} branchId={branchId} view={view} save={save} onChoose={choose} />
      )}
    </Dialog>
  );
}

function Change({
  code,
  branchId,
  view,
  save,
  onChoose,
}: {
  code: WorkRule;
  branchId: number | null;
  view: WorkRulesView;
  save: { error: Error | null; isPending: boolean };
  onChoose: (next: Next) => void;
}) {
  const [typed, setTyped] = useState(String(view.rules[code]));
  const change = view.changes[code];
  const { min, max } = WORK_RULES[code];
  const value = typed.trim() === "" ? view.rules[code] : Number(typed);
  const choices = ruleChoices(code);
  const field = { label: "الرقم الجديد", value: typed, error: fieldErrors(save.error).value };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onChoose(Number(typed));
      }}
      className="grid gap-4"
    >
      {choices ? (
        <SelectField
          {...field}
          label="اختر"
          onChange={({ target }) => setTyped(target.value)}
          required
        >
          {choices.map((words, place) => (
            <option key={words} value={place}>
              {words}
            </option>
          ))}
        </SelectField>
      ) : (
        <TextField
          {...field}
          onChange={({ target }) => setTyped(target.value)}
          type="number"
          inputMode="numeric"
          dir="ltr"
          min={min}
          max={max}
          hint={`من ${ruleValue(code, min)} إلى ${ruleValue(code, max)}`}
          required
        />
      )}
      <div className="rounded-control bg-sand px-4 py-3">
        <p className="font-semibold">
          <Sentence code={code} value={value} />
        </p>
        <p className="text-sm text-muted">{ruleWords(code).effect}</p>
      </div>
      {change && (
        <p className="text-sm text-muted">
          {changeLine(change)}. <LogLink code={code} />
        </p>
      )}
      {/* لا يظهر إلا لما له رقم خاص بهذا المكان */}
      {view.own.rules[code] !== undefined && (
        <div>
          <Button variant="secondary" disabled={save.isPending} onClick={() => onChoose(null)}>
            أعده إلى {branchId === null ? "الرقم الأصلي" : "رقم الشركة"}:{" "}
            {ruleValue(code, view.defaults[code])}
          </Button>
        </div>
      )}
      <FormActions save={save} label="احفظ" />
    </form>
  );
}

function LogLink({ code }: { code: WorkRule }) {
  if (!can(useMe(), "audit.read")) return null;
  const search = queryString({ group: "work_rules", field: WORK_RULES[code].label });
  return (
    <Link href={`/settings/audit${search}`} className={textLink}>
      كل تغييراته
    </Link>
  );
}
