"use client";

import { type CasePerson, simplify, type TicketDetail } from "@dahab/shared";
import { Clock } from "lucide-react";
import { useMemo, useState } from "react";
import { ChooseOption } from "@/components/choices";
import { Button, SelectField, TextField } from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";
import { isLate, stateOf } from "./ticket-text";

const plain = (text: string) =>
  simplify(text.replace(/[ـً-ٰٟ]/g, ""))
    .replaceAll("ؤ", "و")
    .replace(/[ئی]/g, "ي")
    .replaceAll("ک", "ك")
    .toLowerCase();

export function AssigneeField({
  ticket,
  people,
  selected,
  onSelect,
  error,
}: {
  ticket: TicketDetail;
  people: CasePerson[];
  selected: string;
  onSelect: (id: string) => void;
  error: string | undefined;
}) {
  const [search, setSearch] = useState("");
  const index = useMemo(
    () =>
      people.map((person) => ({
        person,
        words: plain(`${person.name} ${person.role}`),
      })),
    [people],
  );
  const matching = (value: string) => {
    const terms = plain(value).split(/\s+/).filter(Boolean);
    return index.filter(({ words }) => terms.every((term) => words.includes(term)));
  };
  const matches = matching(search);
  const chosen = matches.find(({ person }) => person.id === selected)?.person;
  const filter = (value: string) => {
    setSearch(value);
    if (selected && !matching(value).some(({ person }) => person.id === selected)) onSelect("");
  };
  return (
    <div className="grid min-w-0 gap-3 wrap-anywhere">
      <div className="grid gap-2 rounded-control bg-sand px-3 py-2.5 text-sm">
        <dl className="grid min-w-0 gap-2 sm:grid-cols-2">
          <div>
            <dt className="text-muted">المسؤول الحالي</dt>
            <dd className="font-semibold">
              {ticket.isMine
                ? ticket.ownerName
                  ? `${ticket.ownerName} (أنت)`
                  : "أنت"
                : (ticket.ownerName ?? "بلا مسؤول محدد")}
            </dd>
          </div>
          <div aria-live="polite">
            <dt className="text-muted">بعد التحويل</dt>
            <dd className="font-semibold text-link">
              {chosen ? `${chosen.name} · ${chosen.role}` : "لم يُحدّد بعد"}
            </dd>
          </div>
        </dl>
        <p className="flex flex-wrap items-center gap-x-2 border-t border-line pt-2">
          <span
            className={`inline-flex items-center gap-1 font-semibold ${isLate(ticket) ? "text-bad" : ""}`}
          >
            <Clock aria-hidden className="size-4" />
            {stateOf(ticket)}
          </span>
          {ticket.dueAt && !ticket.closedAt && (
            <time dateTime={ticket.dueAt} className="text-muted tabular-nums">
              {formatMoment(ticket.dueAt)}
            </time>
          )}
        </p>
      </div>
      <div className="grid min-w-0 gap-1">
        <TextField
          label="بحث بالاسم أو الدور"
          type="search"
          autoComplete="off"
          value={search}
          onChange={(event) => filter(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.preventDefault();
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-x-2 text-sm">
          <span aria-live="polite" className="text-muted">
            {matches.length
              ? `المعروض ${formatNumber(matches.length)} من ${formatNumber(people.length)}`
              : "لا يوجد تطابق في هذه القائمة."}
          </span>
          {search && (
            <Button type="button" variant="quiet" className="px-2!" onClick={() => filter("")}>
              مسح البحث
            </Button>
          )}
        </div>
      </div>
      <div className="min-w-0 [&_select]:min-w-0 [&_select]:max-w-full">
        <SelectField
          label="لمن؟"
          name="ownerId"
          required
          value={chosen?.id ?? ""}
          onChange={(event) => onSelect(event.target.value)}
          error={error}
        >
          <ChooseOption />
          {matches.map(({ person }) => (
            <option key={person.id} value={person.id}>
              {person.name}، {person.role}
            </option>
          ))}
        </SelectField>
      </div>
    </div>
  );
}
