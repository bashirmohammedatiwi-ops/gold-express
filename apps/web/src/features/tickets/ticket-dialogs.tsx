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
import { type ComponentProps, useState } from "react";
import { ChooseOption, LabelOptions, NamedOptions } from "@/components/choices";
import { ChoiceNoteDialog, NoteDialog } from "@/components/note-dialog";
import { Dialog, FormActions, fieldErrors, Notice, SelectField } from "@/components/ui";
import { PersonPicker } from "@/features/cases/person-picker";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useMe, useSave } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { ticketColleaguesQuery } from "@/lib/work-queries";

export type TicketQuestion = Exclude<TicketStep, "solve" | "take">;
interface Props {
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
type Written = keyof typeof WRITTEN;

/** يصل التاجر في تطبيقه كما كُتب. الزبون يسمعه في الهاتف */
const READ_BY_MERCHANT: Partial<Record<Written, string>> = {
  ask: "ماذا نحتاج منه؟ يقرأ سؤالك في تطبيقه، وتتوقف المهلة حتى يرد",
  reply: "اكتب له إلى أين وصلنا ومتى نعود إليه. يقرؤه في تطبيقه",
};
const isWritten = (step: TicketQuestion): step is Written => step in WRITTEN;

const titleOf = ({ id, topic }: TicketDetail) => `التذكرة ${id}، ${TICKET_TOPICS[topic].label}`;

export function TicketDialog({ step, ...props }: Props & { step: TicketQuestion }) {
  const expectedUserId = useMe().id;
  if (isWritten(step)) {
    const { ticket, onDone, onClose } = props;
    const [title, question, action] = WRITTEN[step];
    const label = (ticket.asker === "merchant" && READ_BY_MERCHANT[step]) || question;
    return (
      <NoteDialog
        path={`/tickets/${ticket.id}/steps`}
        body={{ step, expectedUserId, expectedIsMine: ticket.isMine }}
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

type Fixed = "path" | "description" | "onDone" | "onClose";
function Choice({ ticket, ...rest }: Props & Omit<ComponentProps<typeof ChoiceNoteDialog>, Fixed>) {
  const expectedUserId = useMe().id;
  return (
    <ChoiceNoteDialog
      path={`/tickets/${ticket.id}/steps`}
      description={titleOf(ticket)}
      {...rest}
      body={{ ...rest.body, expectedUserId, expectedIsMine: ticket.isMine }}
    />
  );
}

function AssignDialog(props: Props) {
  const scope = useTicketScope();
  const base = ticketColleaguesQuery(props.ticket.id);
  const query = useQuery({ ...base, queryKey: [...base.queryKey, scope], enabled: !!scope });
  const people = scope && query.isSuccess ? query.data : [];
  return (
    <Choice
      {...props}
      body={{ step: "assign" }}
      title="أعطها لغيرك"
      effect="تصير عنده، وموعدها لا يتغير."
      question="ماذا يحتاج أن يعرف؟"
      action="أعطها له"
    >
      {(errors) => (
        <SelectField
          key={people.length}
          label="لمن؟"
          name="ownerId"
          required
          defaultValue=""
          error={errors.ownerId}
        >
          <ChooseOption />
          <NamedOptions
            items={people.map(({ id, name, role }) => ({ id, name: `${name}، ${role}` }))}
          />
        </SelectField>
      )}
    </Choice>
  );
}

const RaiseDialog = (props: Props) => (
  <Choice
    {...props}
    body={{ step: "raise" }}
    title="ارفع الأولوية"
    effect="يقترب موعدها. والطارئة تنتقل إلى المدير فوراً."
    question="ما الذي جعلها أعجل؟"
    action="ارفعها"
  >
    {(errors) => (
      <SelectField label="إلى" name="priority" required defaultValue="" error={errors.priority}>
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
  const [rating, setRating] = useState("");
  return (
    <Choice
      {...props}
      body={{ step: "confirm", rating: rating || null }}
      title="أغلقها بعد تأكيده"
      effect="اسأله: هل حُلّ طلبك، وكيف كان الرد؟ التقييم السيئ يصل المدير اليوم."
      question="ماذا قال؟ (اختياري)"
      noteIsOptional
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

function TopicDialog({ ticket, onDone, onClose }: Props) {
  const expectedUserId = useMe().id;
  const save = useSave((topic: string | undefined) =>
    api(`/tickets/${ticket.id}/steps`, {
      method: "POST",
      body: { step: "retopic", topic, expectedUserId, expectedIsMine: ticket.isMine },
    }),
  );
  return (
    <Dialog title="الموضوع غير صحيح" description={titleOf(ticket)} onClose={onClose}>
      <form
        onSubmit={(event) => save.mutate(formObject(event).topic, { onSuccess: onDone })}
        className="grid gap-4"
      >
        <SelectField
          label="الموضوع الصحيح"
          name="topic"
          required
          defaultValue=""
          error={fieldErrors(save.error).topic}
        >
          <ChooseOption />
          {TICKET_TOPIC_CODES.filter((code) => code !== ticket.topic).map((code) => (
            <option key={code} value={code}>
              {topicOf(code).label}
            </option>
          ))}
        </SelectField>
        <FormActions save={save} label="صححه" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

/** الأنواع القريبة من موضوعها أولاً، وغيرها بعدها */
function CaseDialog(props: Props) {
  const near = topicOf(props.ticket.topic).cases.filter((kind) => REPORTABLE_KINDS.includes(kind));
  const [kind, setKind] = useState<CaseKind | undefined>(near.length === 1 ? near[0] : undefined);
  const [person, setPerson] = useState(props.ticket.about ?? undefined);
  const isAboutPerson = kind !== undefined && problemOf(kind).about === "courier";
  return (
    <Choice
      {...props}
      body={{ step: "to_case", kind, courierId: isAboutPerson ? (person?.id ?? null) : null }}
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
              <KindOptions kinds={REPORTABLE_KINDS.filter((code) => !near.includes(code))} />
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
