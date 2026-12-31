"use client";

import { CASE_KIND_LABELS, type Case } from "@dahab/shared";
import { Dot, Row, Rows } from "@/components/ui";
import { stateOf, toneOf } from "./case-state";

/** ملف وحده: صفحة الشحنة تعرض الأسطر ولا تحمل برنامج القضية كله */
export const CaseRows = ({ cases }: { cases: Case[] }) =>
  cases.length > 0 && (
    <Rows>
      {cases.map((item) => (
        <Row
          key={item.id}
          mark={<Dot tone={toneOf(item)} />}
          title={CASE_KIND_LABELS[item.kind]}
          detail={detailOf(item)}
          href={`/cases/${item.id}`}
        />
      ))}
    </Rows>
  );

const detailOf = (item: Case): string =>
  [item.branchName ?? "الإدارة العامة", stateOf(item), !item.closedAt && item.ownerName]
    .filter(Boolean)
    .join("، ");
