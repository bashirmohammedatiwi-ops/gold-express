"use client";

import {
  ANNOUNCEMENT_STATUSES,
  type Announcement,
  type AnnouncementStatus,
  AUDIENCES,
} from "@dahab/shared";
import Link from "next/link";
import { useState } from "react";
import { DecisionDialog } from "@/components/decision-dialog";
import { NoteDialog } from "@/components/note-dialog";
import {
  Badge,
  Button,
  Lines,
  Notice,
  Panel,
  PanelTitle,
  type Tone,
  textLink,
} from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";

const TONES: Record<AnnouncementStatus, Tone> = {
  waiting: "warn",
  approved: "good",
  refused: "neutral",
};

/** الإعلان كما كُتب، ومن يصله، وقراره. ما خرج منه نتيجته بدل القرار */
export function AnnouncementCard({ announcement }: { announcement: Announcement }) {
  const { id, title, text, status, isMine, byPhone, reach, note } = announcement;
  const [asked, setAsked] = useState<"approve" | "refuse" | "withdraw">();
  const close = () => setAsked(undefined);
  const path = `/announcements/${id}/decision`;
  const isWaiting = status === "waiting";
  return (
    <Panel waiting={isWaiting && !isMine}>
      <PanelTitle aside={<Badge tone={TONES[status]}>{ANNOUNCEMENT_STATUSES[status]}</Badge>}>
        {title}
      </PanelTitle>
      <div className="grid gap-3 px-5 pb-5">
        <p className="max-w-prose whitespace-pre-line wrap-anywhere">{text}</p>
        <Lines items={factsOf(announcement)} />
        {note && (
          <p>
            <span className="text-muted">ملاحظة {announcement.decidedByName}: </span>
            {note}
          </p>
        )}
        <p className="text-xs text-muted">{peopleOf(announcement)}</p>
        {isWaiting && isMine && (
          <Notice tone="neutral">لا يخرج قبل أن يوافق عليه زميل غيرك.</Notice>
        )}
        {isWaiting && (
          <div className="flex flex-wrap gap-2.5">
            {isMine ? (
              <Button variant="secondary" onClick={() => setAsked("withdraw")}>
                اسحبه
              </Button>
            ) : (
              <>
                <Button onClick={() => setAsked("approve")}>وافق وأرسله</Button>
                <Button variant="secondary" onClick={() => setAsked("refuse")}>
                  ارفضه
                </Button>
              </>
            )}
          </div>
        )}
      </div>
      {(asked === "approve" || asked === "refuse") && (
        <DecisionDialog
          path={path}
          subject="الإعلان"
          description={title}
          effect={`لا يُسحب بعد موافقتك. يصل في التطبيق والبوابة: ${formatNumber(reach?.people ?? 0)}${
            byPhone ? `، وهواتف تصلها رسالة: ${formatNumber(reach?.phones ?? 0)}` : ""
          }.`}
          approve={asked === "approve"}
          onClose={close}
        />
      )}
      {asked === "withdraw" && (
        <NoteDialog
          path={path}
          title="سحب الإعلان"
          description={title}
          label="لماذا تسحبه؟"
          action="اسحبه"
          body={{ approve: false }}
          onClose={close}
        />
      )}
    </Panel>
  );
}

const peopleOf = ({
  preparedByName,
  preparedAt,
  status,
  decidedByName,
  decidedAt,
}: Announcement): string => {
  const prepared = `كتبه ${preparedByName}، ${formatMoment(preparedAt)}`;
  if (!decidedByName || !decidedAt) return prepared;
  const decided = status === "approved" ? "وافق عليه" : "أوقفه";
  return `${prepared} · ${decided} ${decidedByName}، ${formatMoment(decidedAt)}`;
};

type Fact = readonly [label: string, value: React.ReactNode];

function factsOf(announcement: Announcement): Fact[] {
  const { id, status, reach, read, sms, byPhone } = announcement;
  const facts: Fact[] = [["لمن", whoOf(announcement)]];
  if (reach) {
    const verb = status === "waiting" ? "يصل" : "وصل";
    facts.push(["عدد التجار", formatNumber(reach.merchants)]);
    facts.push([`${verb} في التطبيق والبوابة`, formatNumber(reach.people)]);
  }
  if (read !== null) facts.push(["قرأه منهم", formatNumber(read)]);
  if (byPhone && reach && status === "waiting") {
    facts.push(["هواتف تصلها رسالة", formatNumber(reach.phones)]);
  }
  if (sms) {
    facts.push([
      "رسائل الهاتف",
      <Link key="sms" href={`/messages?announcementId=${id}`} className={textLink}>
        خرج {formatNumber(sms.sent)}
        {sms.failed > 0 && `، ولم يُرسل ${formatNumber(sms.failed)}`}
      </Link>,
    ]);
  }
  return facts;
}

const NAMES_SHOWN = 3;
export function whoOf({
  audience,
  placeName,
  merchantNames: names,
}: Pick<Announcement, "audience" | "placeName" | "merchantNames">): string {
  if (names.length > 0) {
    const more = names.length - NAMES_SHOWN;
    const shown = names.slice(0, NAMES_SHOWN).join("، ");
    return more > 0 ? `${shown}، و${formatNumber(more)} غيرهم` : shown;
  }
  return `${placeName ? `تجار ${placeName}` : "تجار الشركة"}: ${AUDIENCES[audience]}`;
}
