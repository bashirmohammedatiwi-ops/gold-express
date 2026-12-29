"use client";

import { COVER_MOST_DAYS, can, type User } from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ChooseOption } from "@/components/choices";
import {
  CheckLine,
  DateField,
  Dialog,
  FormActions,
  fieldErrors,
  ListState,
  SearchInput,
  SelectField,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { useSearchText } from "@/lib/filters";
import { formObject } from "@/lib/form";
import { isoDate } from "@/lib/format";
import { branchesQuery, rolesQuery, useMe, usersQuery, useSave } from "@/lib/queries";

/** أكثر من هذا يُبحث فيه بدل أن يُقرأ */
const MANY = 8;

/** يعطي موظفاً دوراً في فرع آخر، من يوم إلى يوم. بلا موظف: يختاره أولاً */
export function CoverDialog({ user, onClose }: { user?: User; onClose: () => void }) {
  const [person, setPerson] = useState(user);
  if (!person) return <PersonDialog onPick={setPerson} onClose={onClose} />;
  return <CoverForm person={person} onClose={onClose} />;
}

function PersonDialog({ onPick, onClose }: { onPick: (user: User) => void; onClose: () => void }) {
  const search = useSearchText();
  const query = useInfiniteQuery(usersQuery({ q: search.settled, status: "active" }));
  const people = (query.data?.pages[0]?.items ?? []).filter(({ manageable }) => manageable);
  return (
    <Dialog title="من يغطي؟" description="من تدير عمله من الموظفين" onClose={onClose}>
      <SearchInput label="الاسم أو رقم الموبايل" value={search.text} onChange={search.setText} />
      <ul className="mt-3 divide-y divide-line">
        {people.slice(0, MANY).map((one) => (
          <li key={one.id}>
            <button
              type="button"
              onClick={() => onPick(one)}
              className="flex min-h-13 w-full flex-col justify-center py-2 text-start hover:text-link"
            >
              <b className="font-semibold">{one.fullName}</b>
              <span className="text-xs text-muted">
                {one.roleLabel}، {one.branchName ?? one.regionName ?? "الشركة كلها"}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <ListState query={query} empty={people.length === 0} emptyText="لا أحد تديره بهذا الاسم." />
    </Dialog>
  );
}

function CoverForm({ person, onClose }: { person: User; onClose: () => void }) {
  const me = useMe();
  const roles = (useQuery(rolesQuery).data ?? []).filter(
    (role) => role.grantable && role.scopes.includes("branch") && !can(role, "shipments.carry"),
  );
  const [role, setRole] = useState("");
  const [branchIds, setBranchIds] = useState<number[]>(me.branchId ? [me.branchId] : []);
  const save = useSave((body: object) => api("/covers", { method: "POST", body }));
  const errors = fieldErrors(save.error);
  return (
    <Dialog
      title={`تغطية: ${person.fullName}`}
      description={`عمله الآن: ${person.roleLabel}، ${person.branchName ?? person.regionName ?? "الشركة كلها"}. يبقى له، وينتقل بينهما من أعلى الشاشة.`}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          const { startsOn, endsOn, reason } = formObject(event);
          save.mutate(
            { userId: person.id, role, branchIds, startsOn, endsOn, reason },
            { onSuccess: onClose },
          );
        }}
        className="grid gap-4 sm:grid-cols-2"
      >
        <div className="sm:col-span-2">
          <SelectField
            label="بأي دور يعمل هناك"
            value={role}
            onChange={(event) => setRole(event.target.value)}
            required
            error={errors.role ?? errors.userId}
            hint={roles.find(({ key }) => key === role)?.hint}
          >
            <ChooseOption />
            {roles.map(({ key, label }) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="sm:col-span-2">
          <BranchChecks chosen={branchIds} onChange={setBranchIds} error={errors.branchIds} />
        </div>
        <DateField
          label="من يوم"
          name="startsOn"
          defaultValue={isoDate()}
          min={isoDate()}
          required
          error={errors.startsOn}
        />
        <DateField
          label="آخر يوم"
          name="endsOn"
          min={isoDate()}
          max={isoDate(COVER_MOST_DAYS - 1)}
          required
          error={errors.endsOn}
          hint="تنتهي وحدها بعد منتصف ليله."
        />
        <div className="sm:col-span-2">
          <TextField
            label="لماذا"
            name="reason"
            placeholder="مثال: إجازة محاسب الفرع"
            maxLength={200}
            required
            error={errors.reason}
          />
        </div>
        <FormActions save={save} label="أعطِ التغطية" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

function BranchChecks({
  chosen,
  onChange,
  error,
}: {
  chosen: number[];
  onChange: (ids: number[]) => void;
  error: string | undefined;
}) {
  const branches = (useQuery(branchesQuery).data ?? []).filter(({ isActive }) => isActive);
  const [text, setText] = useState("");
  const shown = branches.filter(
    ({ id, name }) => chosen.includes(id) || name.includes(text.trim()),
  );
  return (
    <fieldset>
      <legend className="mb-1 font-semibold">في أي فرع</legend>
      {branches.length > MANY && (
        // بحث داخل النموذج: لا يُحسب كتابة لم تُحفظ
        <SearchInput label="اسم الفرع" value={text} onChange={setText} />
      )}
      <div className="grid max-h-56 grid-cols-2 gap-x-4 overflow-y-auto">
        {shown.map(({ id, name }) => (
          <CheckLine
            key={id}
            checked={chosen.includes(id)}
            onChange={(on) => onChange(on ? [...chosen, id] : chosen.filter((one) => one !== id))}
          >
            {name}
          </CheckLine>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-xs text-bad">
          {error}
        </p>
      )}
    </fieldset>
  );
}
