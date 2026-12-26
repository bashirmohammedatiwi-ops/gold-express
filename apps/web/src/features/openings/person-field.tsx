"use client";

import type { OpeningPerson } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { ChooseOption, NamedOptions } from "@/components/choices";
import { SelectField } from "@/components/ui";
import { openingPeopleQuery } from "@/lib/opening-queries";

/** موظف من الفرع المنتقل. onPick لمن يتغير نموذجه حسب عمل الموظف */
export function PersonField({
  openingId,
  error,
  defaultValue = "",
  onPick,
}: {
  openingId: number;
  error: string | undefined;
  defaultValue?: string;
  onPick?: (person: OpeningPerson | undefined) => void;
}) {
  const people = useQuery(openingPeopleQuery(openingId)).data ?? [];
  return (
    <SelectField
      key={people.length}
      label="الموظف"
      name="userId"
      required
      defaultValue={defaultValue}
      onChange={(event) => onPick?.(people.find(({ id }) => id === event.target.value))}
      error={error}
    >
      <ChooseOption />
      <NamedOptions items={people} />
    </SelectField>
  );
}
