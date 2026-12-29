"use client";

import {
  RULE_GROUPS,
  type RuleChange,
  type RuleGroup,
  ruleSentence,
  ruleWords,
  simplify,
  WORK_RULE_CODES,
  WORK_RULES,
  type WorkRule,
  type WorkRulesView,
} from "@dahab/shared";
import { CalendarCheck, SearchX } from "lucide-react";
import { type ReactNode, useState } from "react";
import { LabelOptions } from "@/components/choices";
import {
  Badge,
  Button,
  FilterSelect,
  Panel,
  SearchInput,
  StateNote,
  Toggle,
} from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { RuleDialog } from "./rule-dialog";
import { changeLine, Sentence } from "./rule-sentence";

export interface RuleFilters {
  group: string;
  changed: string;
}
interface Props {
  branchId: number | null;
  view: WorkRulesView;
  canWrite: boolean;
  filters: RuleFilters;
  onChange: (change: Partial<RuleFilters>) => void;
  /** اختيار الفرع، قبل البحث في الشريط نفسه */
  children: ReactNode;
}
const GROUPS = Object.entries(RULE_GROUPS) as [RuleGroup, string][];

/** الجملة وما يحدث بسببها واسمها في السجل: بأيّها يتذكره من يبحث */
const wordsOf = (code: WorkRule): string =>
  simplify(`${ruleSentence(code).join("")} ${ruleWords(code).effect} ${WORK_RULES[code].label}`);

/** ما حدده الفرع لنفسه يُعرض ولو ساوى رقم الشركة، لأنه لا يتغير معها */
const isChanged = ({ own, defaults }: WorkRulesView, code: WorkRule, branchId: number | null) => {
  const value = own.rules[code];
  return value !== undefined && (branchId !== null || value !== defaults[code]);
};

/** كل رقم داخل جملته. الضغط على السطر يفتح ما يغيّره */
export function RuleList({ branchId, view, canWrite, filters, onChange, children }: Props) {
  const [text, setText] = useState("");
  const [chosen, setChosen] = useState<WorkRule | null>(null);
  const [saved, setSaved] = useState<WorkRule | null>(null);
  const changed = WORK_RULE_CODES.filter((code) => isChanged(view, code, branchId));
  const onlyChanged = filters.changed === "true";
  const sought = simplify(text).split(/\s+/).filter(Boolean);
  const shown = (onlyChanged ? changed : WORK_RULE_CODES).filter(
    (code) =>
      (!filters.group || WORK_RULES[code].group === filters.group) &&
      sought.every((word) => wordsOf(code).includes(word)),
  );
  return (
    <Panel>
      <div className="flex flex-wrap items-center gap-2.5 border-b border-line p-4">
        {children}
        <SearchInput label="ابحث عن رقم" value={text} onChange={setText} />
        <FilterSelect
          label="القسم"
          value={filters.group}
          onChange={({ target }) => onChange({ group: target.value })}
        >
          <option value="">كل الأقسام</option>
          <LabelOptions labels={RULE_GROUPS} />
        </FilterSelect>
        <Toggle
          pressed={onlyChanged}
          onChange={(pressed) => onChange({ changed: pressed ? "true" : "" })}
        >
          المتغيّرة وحدها ({formatNumber(changed.length)})
        </Toggle>
      </div>
      {GROUPS.map(([group, title]) => {
        const codes = shown.filter((code) => WORK_RULES[code].group === group);
        return (
          codes.length > 0 && (
            <section key={group} aria-label={title} className="pt-3">
              <h2 className="px-5 text-lg">{title}</h2>
              <ul className="mx-2 divide-y divide-line pb-2">
                {codes.map((code) => (
                  <RuleRow
                    key={code}
                    code={code}
                    value={view.rules[code]}
                    change={view.changes[code]}
                    badge={
                      changed.includes(code) && (branchId === null ? "متغيّر" : "لهذا الفرع وحده")
                    }
                    isSaved={saved === code}
                    onOpen={canWrite ? () => setChosen(code) : undefined}
                  />
                ))}
              </ul>
            </section>
          )
        );
      })}
      {shown.length === 0 &&
        (onlyChanged && changed.length === 0 ? (
          <StateNote
            icon={CalendarCheck}
            title={
              branchId === null
                ? "كل الأرقام كما بدأت. لم يتغير منها شيء."
                : "يعمل هذا الفرع بأرقام الشركة كلها."
            }
          />
        ) : (
          <StateNote icon={SearchX} title="لا رقم بهذا البحث.">
            <Button
              variant="secondary"
              onClick={() => {
                setText("");
                onChange({ group: "", changed: "" });
              }}
            >
              كل الأرقام
            </Button>
          </StateNote>
        ))}
      {chosen && (
        <RuleDialog
          code={chosen}
          branchId={branchId}
          view={view}
          onClose={() => setChosen(null)}
          onSaved={() => {
            setSaved(chosen);
            setChosen(null);
          }}
        />
      )}
    </Panel>
  );
}

function RuleRow({
  code,
  value,
  change,
  badge,
  isSaved,
  onOpen,
}: {
  code: WorkRule;
  value: number;
  change: RuleChange | undefined;
  badge: string | false;
  isSaved: boolean;
  /** بلا صلاحية يقرأ السطر، ولا يُضغط */
  onOpen: (() => void) | undefined;
}) {
  const content = (
    <>
      <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <span className="font-semibold">
          <Sentence code={code} value={value} isButton={onOpen !== undefined} />
        </span>
        {badge && <Badge tone="brand">{badge}</Badge>}
      </span>
      <span className="mt-0.5 block text-sm text-muted">{ruleWords(code).effect}</span>
      {change && <span className="mt-0.5 block text-xs text-muted">{changeLine(change)}</span>}
      {isSaved && (
        <span role="status" className="mt-0.5 block text-sm font-semibold text-good">
          حُفظ، ويسري من الآن.
        </span>
      )}
    </>
  );
  return (
    <li>
      {onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          className="group block w-full rounded-control px-3 py-3 text-start hover:bg-sand"
        >
          {content}
        </button>
      ) : (
        <div className="px-3 py-3">{content}</div>
      )}
    </li>
  );
}
