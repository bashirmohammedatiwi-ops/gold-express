"use client";

import {
  CASE_KIND_LABELS,
  type CaseKind,
  isAbove,
  problemOf,
  REPORTABLE_KINDS,
  TICKET_PRIORITIES,
  TICKET_PRIORITY_CODES,
  TICKET_RATINGS,
  TICKET_TOPIC_CODES,
  TICKET_TOPICS,
  type TicketDetail,
  type TicketStep,
  topicOf,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { type ComponentProps, useEffect } from "react";
import { ChooseOption, LabelOptions } from "@/components/choices";
import { Button, Notice, SelectField } from "@/components/ui";
import { PersonPicker } from "@/features/cases/person-picker";
import { useSearchText } from "@/lib/filters";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { ticketColleaguesQuery } from "@/lib/work-queries";
import { AssigneeField } from "./assignee-field";

import { type Writing, WrittenDialog } from "./written-ticket";
export type TicketQuestion = Exclude<TicketStep, "solve" | "take">;
interface Props {
  writing: Writing;
  ticket: TicketDetail;
  onDone: () => void;
  onClose: () => void;
}

/** ما تكفيه كتابة: عنوان النافذة، وسؤالها، وزرها */
const WRITTEN = {
  answer: ["وصل رده", "ماذا قال؟", "احفظ رده"],
  ask: ["اسأله عن معلومة", "ماذا نحتاج منه؟ تتوقف المهلة حتى يرد", "سألته"],
  reply: ["رد مؤقت", "ماذا قلت له، ومتى نعود إليه؟", "احفظ الرد"],
  to_follow_up: ["حوّلها للمتابعة", "ماذا تفعل المتابعة؟", "حوّلها"],
  note: ["ملاحظة داخلية", "لا يراها صاحبها", "احفظ"],
  reopen: ["افتحها من جديد", "ما الجديد؟", "افتحها"],
  review: ["نظرت في التقييم", "ماذا فعلنا بعده؟", "احفظ"],
} as const;
export type Written = keyof typeof WRITTEN;

/** يصل التاجر في تطبيقه كما كُتب. الزبون يسمعه في الهاتف */
const READ_BY_MERCHANT: Partial<Record<Written, string>> = {
  ask: "ماذا نحتاج منه؟ يقرأ سؤالك في تطبيقه، وتتوقف المهلة حتى يرد",
  reply: "اكتب له إلى أين وصلنا ومتى نعود إليه. يقرؤه في تطبيقه",
};
export const isWritten = (step: TicketQuestion): step is Written => step in WRITTEN;

const titleOf = ({ id, topic }: TicketDetail) => `التذكرة ${id}، ${TICKET_TOPICS[topic].label}`;

export function TicketDialog({
  step,
  ...props
}: Props & { step: TicketQuestion; writing: Writing }) {
  if (isWritten(step)) {
    const { ticket, onDone, onClose } = props;
    const [title, question, action] = WRITTEN[step];
    const label = (ticket.asker === "merchant" && READ_BY_MERCHANT[step]) || question;
    return (
      <WrittenDialog
        ticket={ticket}
        writing={props.writing}
        description={titleOf(ticket)}
        {...{ title, label, action, onDone, onClose }}
      />
    );
  }
  switch (step) {
    case "to_case":
      return <CaseDialog {...props} />;
    case "assign":
      return <AssignDialog {...props} />;
    case "raise":
      return <RaiseDialog {...props} />;
    case "retopic":
      return <TopicDialog {...props} />;
    case "confirm":
      return <ConfirmDialog {...props} />;
  }
}

function Choice({
  question,
  effect,
  ...props
}: Props &
  Pick<
    ComponentProps<typeof WrittenDialog>,
    "body" | "title" | "action" | "children" | "disabled"
  > & { question: string; effect?: string }) {
  return (
    <WrittenDialog {...props} label={question} description={titleOf(props.ticket)}>
      {(errors) => (
        <>
          {effect && <Notice tone="neutral">{effect}</Notice>}
          {props.children?.(errors)}
        </>
      )}
    </WrittenDialog>
  );
}
function selection({ writing: { draft, set } }: Props) {
  return {
    value: draft?.choice ?? "",
    pick: (choice: string) => {
      if (draft) set({ ...draft, choice });
    },
  };
}
function AssignDialog(props: Props) {
  const scope = useTicketScope();
  const { value, pick } = selection(props);
  const search = useSearchText();
  const current = !!scope && search.text.trim() === search.settled;
  const base = ticketColleaguesQuery(props.ticket.id, useMe().id, search.settled, value);
  const query = useQuery({ ...base, queryKey: [...base.queryKey, scope], enabled: current });
  const ready = current && query.isSuccess && !query.isPlaceholderData;
  const people = ready ? query.data.slice(0, 30) : [];
  const eligible = people.some((p) => p.id === value);
  const { draft, set } = props.writing;
  useEffect(() => {
    if (draft && value && ready && !eligible && !query.isFetching) set({ ...draft, choice: "" });
  }, [draft, value, ready, eligible, query.isFetching, set]);
  return (
    <Choice
      {...props}
      title="أعطها لغيرك"
      body={{ ownerId: value }}
      disabled={!eligible || query.isFetching}
      question="ماذا يحتاج أن يعرف؟"
      action="أعطها له"
    >
      {(errors) => (
        <>
          <AssigneeField
            ticket={props.ticket}
            people={people}
            selected={value}
            onSelect={pick}
            error={errors.ownerId}
            search={search.text}
            onSearch={search.setText}
            loading={!current || query.isPending}
            failed={current && query.isError}
            more={ready && query.data.length > 30}
          />
          {current && query.isError && (
            <div role="alert" className="grid gap-2">
              تعذّر تحديث قائمة الموظفين
              <Button type="button" busy={query.isFetching} onClick={() => void query.refetch()}>
                أعد تحميل الموظفين
              </Button>
            </div>
          )}
        </>
      )}
    </Choice>
  );
}
const RaiseDialog = (props: Props) => (
  <Choice
    {...props}
    body={{ priority: selection(props).value }}
    disabled={
      !TICKET_PRIORITY_CODES.some(
        (code) => code === selection(props).value && isAbove(code, props.ticket.priority),
      )
    }
    title="ارفع الأولوية"
    effect="يقترب موعدها. والطارئة تنتقل إلى المدير فوراً."
    question="ما الذي جعلها أعجل؟"
    action="ارفعها"
  >
    {(errors) => (
      <SelectField
        label="إلى"
        name="priority"
        required
        value={selection(props).value}
        onChange={(e) => selection(props).pick(e.target.value)}
        error={errors.priority}
      >
        <ChooseOption />
        {TICKET_PRIORITY_CODES.filter((code) => isAbove(code, props.ticket.priority)).map(
          (code) => (
            <option key={code} value={code}>
              {TICKET_PRIORITIES[code].label}
            </option>
          ),
        )}
      </SelectField>
    )}
  </Choice>
);

function ConfirmDialog(props: Props) {
  const { value: rating, pick: setRating } = selection(props);
  return (
    <Choice
      {...props}
      body={{ step: "confirm", rating: rating || null }}
      title="أغلقها بعد تأكيده"
      effect="اسأله: هل حُلّ طلبك، وكيف كان الرد؟ التقييم السيئ يصل المدير اليوم."
      question="ماذا قال؟ (اختياري)"
      action="أغلقها"
    >
      {() => (
        <SelectField
          label="تقييمه"
          value={rating}
          onChange={(event) => setRating(event.target.value)}
        >
          <option value="">لم يقيّم</option>
          <LabelOptions labels={TICKET_RATINGS} />
        </SelectField>
      )}
    </Choice>
  );
}

function TopicDialog(props: Props) {
  const { value, pick } = selection(props);
  const topics = TICKET_TOPIC_CODES.filter(
    (code) => code !== props.ticket.topic && (props.ticket.number || !topicOf(code).needsShipment),
  );
  return (
    <Choice
      {...props}
      title="الموضوع غير صحيح"
      body={{ topic: value }}
      disabled={!topics.some((code) => code === value)}
      question=""
      action="صححه"
    >
      {(errors) => (
        <SelectField
          label="الموضوع الصحيح"
          name="topic"
          required
          value={value}
          onChange={(e) => pick(e.target.value)}
          error={errors.topic}
        >
          <ChooseOption />
          {topics.map((code) => (
            <option key={code} value={code}>
              {topicOf(code).label}
            </option>
          ))}
        </SelectField>
      )}
    </Choice>
  );
}
function CaseDialog(props: Props) {
  const {
    ticket,
    writing: { draft, set },
  } = props;
  const allowed = REPORTABLE_KINDS.filter(
    (code) =>
      ticket.number ||
      (problemOf(code).about !== "shipment" &&
        (problemOf(code).about !== "merchant" || ticket.merchantName)),
  );
  const near = topicOf(ticket.topic).cases.filter((kind) => allowed.includes(kind));
  const kind =
    draft?.choice === undefined
      ? near.length === 1
        ? near[0]
        : undefined
      : allowed.find((k) => k === draft.choice);
  const person =
    draft?.person === undefined ? (ticket.about ?? undefined) : (draft.person ?? undefined);
  const setPerson = (p: TicketDetail["about"] | undefined) => {
    if (draft) set({ ...draft, person: p ?? null });
  };
  const setKind = selection(props).pick;
  const isAboutPerson = kind !== undefined && problemOf(kind).about === "courier";
  return (
    <Choice
      {...props}
      disabled={!kind || (isAboutPerson && !person)}
      body={{ kind, courierId: isAboutPerson ? (person?.id ?? null) : null }}
      title="افتح قضية"
      effect="لا نعده بمبلغ قبل قرار القضية. وعندما تُغلق تعود التذكرة لتخبره بالنتيجة."
      question="ماذا حدث؟"
      action="افتح القضية"
    >
      {(errors) => (
        <>
          <SelectField
            label="نوعها"
            required
            value={kind ?? ""}
            onChange={(event) => setKind(event.target.value as CaseKind)}
            error={errors.kind}
          >
            <ChooseOption />
            <optgroup label="الأقرب">
              <KindOptions kinds={near} />
            </optgroup>
            <optgroup label="غيرها">
              <KindOptions kinds={allowed.filter((code) => !near.includes(code))} />
            </optgroup>
          </SelectField>
          {kind && <Notice tone="neutral">{problemOf(kind).guide}</Notice>}
          {isAboutPerson && (
            <PersonPicker value={person} onChange={setPerson} error={errors.courierId} />
          )}
        </>
      )}
    </Choice>
  );
}

const KindOptions = ({ kinds }: { kinds: readonly CaseKind[] }) =>
  kinds.map((code) => (
    <option key={code} value={code}>
      {CASE_KIND_LABELS[code]}
    </option>
  ));
