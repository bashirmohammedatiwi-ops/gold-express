"use client";

import type { CasePerson } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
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
  purpose,
  value,
  onChange,
  error,
}: {
  label?: string;
  hint?: string;
  purpose?: "charge";
  value: CasePerson | undefined;
  onChange: (person: CasePerson | undefined) => void;
  error?: string | undefined;
}) {
  const search = useSearchText();
  const scope = useTicketScope();
  const ready =
    !!scope && !value && search.text.trim() === search.settled && search.settled.length > 1;
  if (value) {
    return (
      <div className="grid gap-1 wrap-anywhere">
        <Picked
          name={value.name}
          detail={
            <>
              {value.role} · {reference(value)}
            </>
          }
          onChange={() => onChange(undefined)}
        />
        {error && (
          <p role="alert" className="text-sm text-bad">
            {error}
          </p>
        )}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <TextField
        label={label}
        hint={hint}
        type="search"
        maxLength={100}
        autoComplete="off"
        onKeyDown={(e) => {
          if (e.key === "Enter") e.preventDefault();
        }}
        placeholder="اسم المندوب أو الموظف"
        value={search.text}
        onChange={(event) => search.setText(event.target.value)}
        error={error}
      />
      {ready ? (
        <PeoplePage
          key={JSON.stringify([scope, purpose, search.settled])}
          q={search.settled}
          scope={scope}
          purpose={purpose}
          onChoose={onChange}
        />
      ) : (
        <p role="status" className="text-xs text-muted">
          {search.text.trim().length < 2 ? "اكتب حرفين على الأقل من الاسم." : "جارٍ البحث…"}
        </p>
      )}
    </div>
  );
}

const SIZE = 8;
const reference = (person: CasePerson) => (
  <bdi dir="ltr" className="font-mono">
    {person.id.slice(-8)}
  </bdi>
);

function PeoplePage({
  q,
  scope,
  purpose,
  onChoose,
}: {
  q: string;
  scope: string;
  purpose: "charge" | undefined;
  onChoose: (person: CasePerson) => void;
}) {
  const [offset, setOffset] = useState(0);
  const status = useRef<HTMLParagraphElement>(null);
  const user = useMe();
  const query = useQuery(casePeopleQuery(q, scope, user.id, purpose, offset));
  const busy = query.isPending || query.isFetching;
  const found = !busy && query.isSuccess && !query.isPlaceholderData ? query.data : undefined;
  const next = found?.length === SIZE;
  function go(to: number) {
    status.current?.focus();
    setOffset(to);
  }
  return (
    <>
      <p ref={status} tabIndex={-1} role="status" className="scroll-mt-4 text-sm text-muted">
        {busy
          ? "جارٍ البحث…"
          : found?.length
            ? offset === 0 && next
              ? "أول 8 نتائج. اكتب الاسم كاملاً لتضييق البحث."
              : found.length === 1
                ? `النتيجة ${offset + 1}`
                : `النتائج من ${offset + 1} إلى ${offset + found.length}`
            : found
              ? offset === 0
                ? "لا أحد بهذا الاسم ضمن نطاقك."
                : "انتهت النتائج. ارجع إلى الصفحة السابقة."
              : null}
      </p>
      {found?.some((person, i) =>
        found.some(
          (other, j) => i !== j && person.name === other.name && person.role === other.role,
        ),
      ) && (
        <p className="text-sm font-semibold">
          أسماء متطابقة. تحقّق من آخر 8 خانات من المعرّف قبل الاختيار.
        </p>
      )}
      <ul className="grid gap-2 sm:grid-cols-2">
        {!busy && query.isError && (
          <li role="alert">
            تعذّر البحث{" "}
            <Button
              type="button"
              onClick={() => {
                status.current?.focus();
                void query.refetch();
              }}
            >
              أعد المحاولة
            </Button>
          </li>
        )}
        {found?.map((person) => (
          <li key={person.id}>
            <button
              type="button"
              className="grid w-full gap-0.5 rounded-control bg-brand-tint px-3 py-2 text-start wrap-anywhere text-link hover:brightness-95"
              onClick={() => onChoose(person)}
            >
              <strong>{person.name}</strong>
              <span className="flex flex-wrap items-center justify-between gap-x-2 text-xs">
                {person.role} {reference(person)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {(offset > 0 || next) && (
        <nav
          aria-label="صفحات نتائج الأشخاص"
          className="flex flex-wrap items-center justify-between gap-2"
        >
          {offset > 0 && (
            <Button variant="secondary" onClick={() => go(offset - SIZE)}>
              السابق
            </Button>
          )}
          <span className="text-xs text-muted">صفحة {1 + offset / SIZE}</span>
          {next && (
            <Button variant="secondary" onClick={() => go(offset + SIZE)}>
              التالي
            </Button>
          )}
        </nav>
      )}
    </>
  );
}
