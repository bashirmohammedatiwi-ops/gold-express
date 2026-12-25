"use client";

import { LEDGER_CHECKS, type LedgerCheck, type LedgerCheckResult } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Page } from "@/components/page";
import {
  type DotTone,
  Lines,
  ListState,
  More,
  Notice,
  Panel,
  Pick,
  Picks,
  WorkColumns,
  WorkPanel,
} from "@/components/ui";
import { MoneyTabs } from "@/features/cash/money-tabs";
import { formatDate, formatMoment, formatNumber } from "@/lib/format";
import { ledgerChecksQuery } from "@/lib/money-queries";

const toneOf = ({ failures }: Pick<LedgerCheck, "failures">): DotTone =>
  failures === 0 ? "good" : "bad";
const resultOf = (failures: number) =>
  failures === 0 ? "سليم" : `خلل في ${formatNumber(failures)}`;

/** كل ليلة تُراجع كل القيود. السليم سطر واحد، والخلل يُفتح بأرقامه */
export default function LedgerChecksPage() {
  const query = useQuery(ledgerChecksQuery);
  const [day, setDay] = useState<string>();
  const nights = query.data ?? [];
  const chosen = nights.find((night) => night.day === day) ?? nights[0];
  return (
    <Page
      work
      title="الفحص الليلي"
      description="كل ليلة بعد الثالثة، على حسابات الشركة كلها"
      header={<MoneyTabs />}
      download={{ name: "ledger-checks" }}
    >
      {chosen ? (
        <WorkColumns
          list={
            <Panel>
              <Picks label="الليالي">
                {nights.map((night) => (
                  <Pick
                    key={night.day}
                    tone={toneOf(night)}
                    title={formatDate(night.day)}
                    aside={resultOf(night.failures)}
                    chosen={night === chosen}
                    onPick={() => setDay(night.day)}
                  />
                ))}
              </Picks>
            </Panel>
          }
        >
          <Night night={chosen} />
        </WorkColumns>
      ) : (
        <Panel>
          <ListState query={query} empty emptyText="أول فحص يعمل الليلة بعد الثالثة." />
        </Panel>
      )}
    </Page>
  );
}

function Night({ night: { finishedAt, failures, results } }: { night: LedgerCheck }) {
  const broken = results.filter((result) => result.failures > 0);
  const sound = results.filter((result) => result.failures === 0);
  return (
    <WorkPanel>
      <Notice tone={failures === 0 ? "good" : "bad"}>
        <b className="text-lg">
          {failures === 0 ? "كل الحسابات سليمة" : `خلل في ${formatNumber(broken.length)} من البنود`}
        </b>
        <span className="block">انتهى {formatMoment(finishedAt)}</span>
      </Notice>
      {broken.map((result) => (
        <Broken key={result.code} result={result} />
      ))}
      <More label={`بنود سليمة: ${formatNumber(sound.length)}`}>
        <ul className="list-inside list-disc leading-8">
          {sound.map(({ code }) => (
            <li key={code}>{LEDGER_CHECKS[code]}</li>
          ))}
        </ul>
      </More>
    </WorkPanel>
  );
}

const Broken = ({ result: { code, failures, first } }: { result: LedgerCheckResult }) => (
  <section>
    <h2 className="mb-2 text-base">
      {LEDGER_CHECKS[code]}: {formatNumber(failures)}
    </h2>
    <Lines
      items={first.map(({ label, expected, actual }) => [
        label,
        `${formatNumber(actual)} بدل ${formatNumber(expected)}`,
      ])}
    />
  </section>
);
