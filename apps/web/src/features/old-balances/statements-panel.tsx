"use client";

import {
  can,
  type OpeningStatement,
  STATEMENT_VIEW_LABELS,
  type StatementView,
} from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { LabelOptions } from "@/components/choices";
import { NoteDialog } from "@/components/note-dialog";
import {
  Badge,
  Button,
  FilterSelect,
  ListState,
  LoadMore,
  Panel,
  PanelTitle,
  Row,
  Rows,
  textLink,
} from "@/components/ui";
import { DownloadButton } from "@/features/downloads/download-button";
import { formatMoment, formatNumber } from "@/lib/format";
import { statementsQuery } from "@/lib/opening-queries";
import { useMe } from "@/lib/queries";

interface Asked {
  is: "confirm" | "paper";
  statement: OpeningStatement;
}

/** لا يُدفع رصيد قديم قبل أن تتأكد منه الإدارة ويوافق عليه صاحبه */
export function StatementsPanel({ openingId }: { openingId: number }) {
  const me = useMe();
  const [view, setView] = useState<StatementView | "">("silent");
  const [asked, setAsked] = useState<Asked>();
  const filters = { openingId, view };
  const query = useInfiniteQuery(statementsQuery(filters));
  const statements = query.data?.pages.flatMap((page) => page.items) ?? [];
  const mayConfirm = me.scope === "company" && can(me, "openings.check");
  const maySign = can(me, "openings.prepare") || can(me, "openings.sign");
  return (
    <Panel>
      <PanelTitle
        aside={
          <span className="flex gap-2">
            <FilterSelect
              label="كشوف التجار"
              value={view}
              onChange={(event) => setView(event.target.value as StatementView | "")}
            >
              <option value="">كل التجار</option>
              <LabelOptions labels={STATEMENT_VIEW_LABELS} />
            </FilterSelect>
            <DownloadButton name="opening-statements" filters={filters} />
          </span>
        }
      >
        كشوف التجار
      </PanelTitle>
      <Rows>
        {statements.map((statement) => {
          const { merchantId, merchantName, balance, isConfirmed, answer } = statement;
          return (
            <Row
              key={merchantId}
              title={
                <Link href={`/merchants/${merchantId}`} className={textLink}>
                  {merchantName}
                </Link>
              }
              detail={stateOf(statement)}
              aside={
                <span className="flex flex-wrap items-center justify-end gap-2">
                  <b dir="ltr" className="tabular-nums">
                    {formatNumber(balance)}
                  </b>
                  {answer && (
                    <Badge tone={answer === "agreed" ? "good" : "bad"}>
                      {answer === "agreed" ? "وافق" : "اعترض"}
                    </Badge>
                  )}
                  {mayConfirm && !isConfirmed && (
                    <Button
                      variant="secondary"
                      onClick={() => setAsked({ is: "confirm", statement })}
                    >
                      تأكدت منه
                    </Button>
                  )}
                  {maySign && !answer && (
                    <Button
                      variant="secondary"
                      onClick={() => setAsked({ is: "paper", statement })}
                    >
                      وقّع على ورقة
                    </Button>
                  )}
                </span>
              }
            />
          );
        })}
      </Rows>
      <ListState query={query} empty={statements.length === 0} emptyText="لا أحد هنا." />
      <LoadMore query={query} />
      {asked && <AskedDialog {...asked} onClose={() => setAsked(undefined)} />}
    </Panel>
  );
}

function stateOf({
  isConfirmed,
  confirmedByName,
  answer,
  answeredAt,
  answeredByName,
  paper,
}: OpeningStatement): string {
  const office = isConfirmed ? `تأكد منه ${confirmedByName}` : "لم تتأكد منه الإدارة";
  if (!answer) return `${office}، ولم يجب بعد`;
  const how = paper ? `على الورقة ${paper} عند ${answeredByName}` : `من تطبيقه: ${answeredByName}`;
  return `${office}، وأجاب ${how}${answeredAt ? `، ${formatMoment(answeredAt)}` : ""}`;
}

const AskedDialog = ({
  is,
  statement: { merchantId, merchantName, balance },
  onClose,
}: Asked & { onClose: () => void }) =>
  is === "confirm" ? (
    <NoteDialog
      path={`/opening-statements/${merchantId}/confirm`}
      title={`رصيد ${merchantName}`}
      description={`في الكشف ${formatNumber(balance)} د.ع. اتصل به على رقم تعرفه، لا على رقم جاء من الفرع`}
      label="كيف تأكدت، وماذا قال؟"
      action="تأكدت"
      onClose={onClose}
    />
  ) : (
    <NoteDialog
      path={`/opening-statements/${merchantId}/paper`}
      field="paper"
      title={`${merchantName} وقّع على كشفه`}
      description="يغني توقيعه عن جوابه من التطبيق"
      label="رقم الورقة"
      action="احفظ الرقم"
      onClose={onClose}
    />
  );
