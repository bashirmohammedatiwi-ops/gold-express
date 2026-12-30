"use client";

import type { CasePerson, TicketDetail } from "@dahab/shared";
import { Clock } from "lucide-react";

import { ChooseOption } from "@/components/choices";
import { Button, SelectField, TextField } from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";
import { isLate, stateOf } from "./ticket-text";

export function AssigneeField({
  search,
  onSearch,
  loading,
  failed,
  more,
  ticket,
  people,
  selected,
  onSelect,
  error,
}: {
  search: string;
  onSearch: (value: string) => void;
  loading: boolean;
  failed: boolean;
  more: boolean;
  ticket: TicketDetail;
  people: CasePerson[];
  selected: string;
  onSelect: (id: string) => void;
  error: string | undefined;
}) {
  const chosen = people.find((person) => person.id === selected);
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
          maxLength={100}
          placeholder="مثلاً أحمد متابعة"
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.preventDefault();
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-x-2 text-sm">
          <span aria-live="polite" className="text-muted">
            {loading
              ? "جارٍ البحث عن الموظفين…"
              : failed
                ? ""
                : more
                  ? "أول ٣٠ نتيجة. اكتب اسماً أدق أو أضف الدور."
                  : people.length
                    ? `عدد النتائج ${formatNumber(people.length)}`
                    : search.trim()
                      ? "لا يوجد تطابق. جرّب اسماً أو دوراً آخر."
                      : "لا يوجد موظف آخر مؤهل للتحويل الآن."}
          </span>
          {search && (
            <Button type="button" variant="quiet" className="px-2!" onClick={() => onSearch("")}>
              مسح البحث
            </Button>
          )}
        </div>
      </div>
      <div className="min-w-0 [&_select]:min-w-0 [&_select]:max-w-full">
        <SelectField
          label="لمن؟"
          name="ownerId"
          disabled={people.length === 0}
          required
          value={chosen?.id ?? ""}
          onChange={(event) => onSelect(event.target.value)}
          error={error}
        >
          <ChooseOption />
          {people.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name}، {person.role}
            </option>
          ))}
        </SelectField>
      </div>
    </div>
  );
}
