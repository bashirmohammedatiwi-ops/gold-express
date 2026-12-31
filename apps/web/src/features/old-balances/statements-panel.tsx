"use client";

import {
  can,
  OPENING_CALL_LABELS,
  type OpeningStatement,
  STATEMENT_VIEW_LABELS,
  type StatementView,
} from "@dahab/shared";
import { useInfiniteQuery, useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { LabelOptions } from "@/components/choices";
import { NoteDialog } from "@/components/note-dialog";
import { PaperDialog } from "@/components/paper-dialog";
import { PhotoDialog } from "@/components/photo-strip";
import {
  Badge,
  Button,
  FilterSelect,
  FormError,
  ListState,
  LoadMore,
  Panel,
  PanelTitle,
  Row,
  Rows,
  textLink,
} from "@/components/ui";
import { DownloadButton } from "@/features/downloads/download-button";
import { downloadFile } from "@/lib/download";
import { formatMoment, formatNumber } from "@/lib/format";
import { statementsQuery } from "@/lib/opening-queries";
import { useMe } from "@/lib/queries";

interface Asked {
  is: "confirm" | "paper" | "photo";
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
            <DownloadButton name="opening-statements" filters={filters} label="نزّل الكشوف" />
          </span>
        }
      >
        كشوف التجار
      </PanelTitle>
      <Rows>
        {statements.map((statement) => {
          const { merchantId, merchantName, balance, isConfirmed, answer, call } = statement;
          return (
            <Row
              key={merchantId}
              title={
                <Link href={`/merchants/${merchantId}`} className={textLink}>
                  {merchantName}
                </Link>
              }
              detail={[calledHim(statement), stateOf(statement)].filter(Boolean).join("، ")}
              asideBelow
              aside={
                <span className="flex flex-wrap items-center gap-2 sm:justify-end">
                  <b dir="ltr" className="tabular-nums">
                    {formatNumber(balance)}
                  </b>
                  {call?.result === "denied" && !isConfirmed && <Badge tone="bad">نفى رصيده</Badge>}
                  {answer && (
                    <Badge tone={answer === "agreed" ? "good" : "bad"}>
                      {answer === "agreed" ? "وافق" : "اعترض"}
                    </Badge>
                  )}
                  {statement.paperPhoto && (
                    <Button
                      variant="quiet"
                      aria-label={`صورة ورقة ${merchantName}`}
                      onClick={() => setAsked({ is: "photo", statement })}
                    >
                      صورة الورقة
                    </Button>
                  )}
                  {mayConfirm && !isConfirmed && (
                    <Button
                      variant="secondary"
                      onClick={() => setAsked({ is: "confirm", statement })}
                    >
                      تأكدت منه
                    </Button>
                  )}
                  {maySign && !answer && <PaperButton statement={statement} />}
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

/** كشفه على ورقة يوقّعها من لا يستعمل التطبيق */
function PaperButton({ statement: { merchantId, merchantName } }: { statement: OpeningStatement }) {
  const print = useMutation({
    mutationFn: () => downloadFile(`/opening-statements/${merchantId}/paper`),
  });
  return (
    <>
      <FormError error={print.error} />
      <Button
        variant="quiet"
        aria-label={`كشف ${merchantName} للتوقيع`}
        busy={print.isPending}
        onClick={() => print.mutate()}
      >
        نزّل كشفه
      </Button>
    </>
  );
}

/** ما قاله حين اتصلت به الإدارة، وعن أي مبلغ سُئل إذا تغير بعدها */
function calledHim({ call, balance }: OpeningStatement): string | null {
  if (!call) return null;
  const about = call.amount === balance ? "" : ` عن ${formatNumber(call.amount)}`;
  const said = call.note ? `: ${call.note}` : "";
  return `ليلة النقل ${OPENING_CALL_LABELS[call.result]}${about}${said}`;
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
  statement,
  statement: { merchantId, merchantName, balance },
  onClose,
}: Asked & { onClose: () => void }) =>
  is === "photo" && statement.paperPhoto ? (
    <PhotoDialog
      title={`ورقة ${merchantName}`}
      description={`رقمها ${statement.paper}، سجّلها ${statement.answeredByName}`}
      photo={statement.paperPhoto}
      onClose={onClose}
    />
  ) : is === "confirm" ? (
    <NoteDialog
      path={`/opening-statements/${merchantId}/confirm`}
      title={`رصيد ${merchantName}`}
      description={`في الكشف ${formatNumber(balance)} د.ع. اتصل به على رقم تعرفه، لا على رقم جاء من الفرع${calledHim(statement) ? `. ${calledHim(statement)}` : ""}`}
      label="كيف تأكدت، وماذا قال؟"
      action="تأكدت"
      onClose={onClose}
    />
  ) : (
    <PaperDialog
      path={`/opening-statements/${merchantId}`}
      title={`${merchantName} وقّع على كشفه`}
      description="يغني توقيعه عن جوابه من التطبيق"
      onClose={onClose}
    />
  );
