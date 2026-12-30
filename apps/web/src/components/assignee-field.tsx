"use client";

import { useQuery } from "@tanstack/react-query";
import { Clock } from "lucide-react";
import { useEffect } from "react";
import { ChooseOption } from "@/components/choices";
import { Button, SelectField, TextField } from "@/components/ui";
import { useSearchText } from "@/lib/filters";
import { formatMoment, formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { colleaguesQuery } from "@/lib/work-queries";
export function useAssignee(
  resource: "case" | "ticket",
  id: number,
  value: string,
  pick: (value: string) => void,
) {
  const scope = useTicketScope();
  const search = useSearchText();
  const current = !!scope && search.text.trim() === search.settled;
  const base = colleaguesQuery(resource, id, useMe().id, search.settled, value);
  const query = useQuery({ ...base, queryKey: [...base.queryKey, scope], enabled: current });
  const ready = current && query.isSuccess && !query.isPlaceholderData;
  const people = ready ? query.data.slice(0, 30) : [];
  const eligible = people.some((person) => person.id === value);
  useEffect(() => {
    if (value && ready && !eligible && !query.isFetching) pick("");
  }, [value, ready, eligible, query.isFetching, pick]);
  return {
    eligible: eligible && !query.isFetching,
    people,
    selected: value,
    onSelect: pick,
    search: search.text,
    onSearch: search.setText,
    loading: !current || query.isPending,
    failed: current && query.isError,
    more: ready && query.data.length > 30,
    retry: () => void query.refetch(),
    busy: query.isFetching,
  };
}

export function AssigneeField({
  field,
  label,
  item,
  status,
  late,
  error,
}: {
  field: ReturnType<typeof useAssignee>;
  label: string;
  item: {
    isMine: boolean;
    ownerName: string | null;
    closedAt: string | null;
    dueAt: string | null;
  };
  status: string;
  late: boolean;
  error: string | undefined;
}) {
  const { search, onSearch, loading, failed, more, people, selected, onSelect, retry, busy } =
    field;
  const chosen = people.find((person) => person.id === selected);
  return (
    <div className="grid min-w-0 gap-3 wrap-anywhere">
      <div className="grid gap-2 rounded-control bg-sand px-3 py-2.5 text-sm">
        <dl className="grid min-w-0 gap-2 sm:grid-cols-2">
          <div>
            <dt className="text-muted">المسؤول الحالي</dt>
            <dd className="font-semibold">
              {item.isMine
                ? item.ownerName
                  ? `${item.ownerName} (أنت)`
                  : "أنت"
                : (item.ownerName ?? "بلا مسؤول محدد")}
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
            className={`inline-flex items-center gap-1 font-semibold ${late ? "text-bad" : ""}`}
          >
            <Clock aria-hidden className="size-4" />
            {status}
          </span>
          {item.dueAt && !item.closedAt && (
            <time dateTime={item.dueAt} className="text-muted tabular-nums">
              {formatMoment(item.dueAt)}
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
      {failed && (
        <div role="alert" className="grid gap-2">
          تعذّر تحديث قائمة الموظفين
          <Button type="button" busy={busy} onClick={retry}>
            أعد جلب قائمة الموظفين
          </Button>
        </div>
      )}
      <div className="min-w-0 [&_select]:min-w-0 [&_select]:max-w-full">
        <SelectField
          label={label}
          name="ownerId"
          disabled={busy || people.length === 0}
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
