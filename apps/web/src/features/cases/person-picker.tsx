"use client";

import type { CasePerson } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Picked } from "@/components/picked";
import { Button, TextField } from "@/components/ui";
import { useSearchText } from "@/lib/filters";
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
  const found = useQuery(casePeopleQuery(search.settled)).data;
  if (value) {
    return <Picked name={value.name} detail={value.role} onChange={() => onChange(undefined)} />;
  }
  return (
    <div className="flex flex-col gap-2">
      <TextField
        label={label}
        hint={hint}
        type="search"
        placeholder="اسم المندوب أو الموظف"
        value={search.text}
        onChange={(event) => search.setText(event.target.value)}
        error={error}
      />
      <ul className="flex flex-wrap gap-2">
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
