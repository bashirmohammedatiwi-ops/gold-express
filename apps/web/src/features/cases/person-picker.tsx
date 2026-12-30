"use client";

import type { CasePerson } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Picked } from "@/components/picked";
import { Button, TextField } from "@/components/ui";
import { useSearchText } from "@/lib/filters";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { casePeopleQuery } from "@/lib/work-queries";

/** مندوب أو موظف، بالاسم */
export function PersonPicker({
  label = "من تخصه؟",
  hint,
  value,
  onChange,
  error,
}: {
  label?: string;
  hint?: string;
  value: CasePerson | undefined;
  onChange: (person: CasePerson | undefined) => void;
  error?: string | undefined;
}) {
  const search = useSearchText();
  const scope = useTicketScope();
  const ready =
    !!scope && !value && search.text.trim() === search.settled && search.settled.length > 1;
  const query = useQuery({ ...casePeopleQuery(search.settled, scope, useMe().id), enabled: ready });
  const found = ready && query.isSuccess ? query.data : undefined;
  if (value) {
    return <Picked name={value.name} detail={value.role} onChange={() => onChange(undefined)} />;
  }
  return (
    <div className="flex flex-col gap-2">
      <TextField
        label={label}
        hint={hint}
        type="search"
        onKeyDown={(e) => {
          if (e.key === "Enter") e.preventDefault();
        }}
        placeholder="اسم المندوب أو الموظف"
        value={search.text}
        onChange={(event) => search.setText(event.target.value)}
        error={error}
      />
      <ul className="flex flex-wrap gap-2">
        {ready && query.isError && (
          <li role="alert">
            تعذّر البحث{" "}
            <Button type="button" onClick={() => void query.refetch()}>
              أعد المحاولة
            </Button>
          </li>
        )}
        {found?.map((person) => (
          <li key={person.id}>
            <Button variant="secondary" onClick={() => onChange(person)}>
              {person.name}، {person.role}
            </Button>
          </li>
        ))}
        {found?.length === 0 && <li className="text-xs text-muted">لا أحد بهذا الاسم.</li>}
      </ul>
    </div>
  );
}
