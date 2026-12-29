"use client";

import {
  addDays,
  COVER_MOST_BRANCHES,
  COVER_MOST_DAYS,
  can,
  daysBetween,
  type Me,
  PERMISSION_LABELS,
  placeKey,
  type Role,
  scopeContains,
  type User,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ChooseOption } from "@/components/choices";
import {
  Button,
  CheckLine,
  DateField,
  Dialog,
  DialogEnd,
  FormError,
  fieldErrors,
  ListState,
  Notice,
  SearchInput,
  SelectField,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { dayText, formatNumber, isoDate } from "@/lib/format";
import { branchesQuery, rolesQuery, useMe, useSave } from "@/lib/queries";
import { useGivesCovers } from "./cover-queries";

type BranchChoice = { id: number; name: string };
type Props = { person: User; onClose: () => void };

export function CoverForm({ person, onClose }: Props) {
  const me = useMe();
  const allowed = useGivesCovers() && person.isActive && person.manageable && person.id !== me.id;
  const query = useQuery({ ...rolesQuery, enabled: allowed });
  const roles = query.data ?? [];
  const home = roles.find((r) => r.key === person.role);
  const choices = roles.filter(
    (r) => r.grantable && r.scopes.includes("branch") && !can(r, "shipments.carry"),
  );
  return (
    <Dialog
      wide
      title={`تغطية: ${person.fullName}`}
      description={`عمله الأصلي: ${person.roleLabel}، ${person.branchName ?? person.regionName ?? "الشركة كلها"}. يبقى له ويختار عملاً واحداً في كل مرة.`}
      onClose={onClose}
    >
      {!allowed ? (
        <Notice tone="warn">لا يمكنك إعطاء هذا الموظف تغطية.</Notice>
      ) : query.isError || !home ? (
        <ListState query={query} empty emptyText="تعذّر التحقق من دور الموظف." />
      ) : !home.grantable ? (
        <Notice tone="warn">لم تعد تملك صلاحية إدارة موظفي هذا الدور.</Notice>
      ) : can(home, "shipments.carry") ? (
        <Notice tone="warn">المندوب لا يغطي، لأن عهدته تُسلّم في فرعه.</Notice>
      ) : !choices.length ? (
        <Notice tone="warn">لا توجد أدوار فروع يمكنك منحها للتغطية.</Notice>
      ) : (
        <Assignment
          key={`${me.id}:${me.scope}:${me.regionId}:${me.branchId}:${person.id}`}
          person={person}
          me={me}
          roles={choices}
          onClose={onClose}
        />
      )}
    </Dialog>
  );
}

function Assignment({ person, me, roles, onClose }: Props & { me: Me["user"]; roles: Role[] }) {
  const mayRead = can(me, "branches.read");
  const directory = useQuery({ ...branchesQuery, enabled: mayRead });
  // بلا دليل لا نأخذ رقم فرع من الرابط أو من الموظف المستهدف. فرع المنفذ وحده معلوم من جلسته.
  const branches: BranchChoice[] = mayRead
    ? (directory.data ?? []).filter(
        (branch) =>
          branch.isActive &&
          scopeContains(me, {
            scope: "branch",
            branchId: branch.id,
            branchRegionId: branch.regionId,
            regionId: null,
          }),
      )
    : me.scope === "branch" && me.branchId !== null
      ? [{ id: me.branchId, name: me.branchName ?? "فرعي" }]
      : [];
  const [key, setKey] = useState("");
  const [ids, setIds] = useState<number[]>(
    me.scope === "branch" && me.branchId !== null ? [me.branchId] : [],
  );
  const [startsOn, setStart] = useState(() => isoDate());
  const [endsOn, setEnd] = useState("");
  const [reason, setReason] = useState("");
  const save = useSave((body: object) => api("/covers", { method: "POST", body }));
  const errors = fieldErrors(save.error);
  const role = roles.find((one) => one.key === key);
  const selected = ids.flatMap((id) => branches.filter((branch) => branch.id === id));
  const unchanged = role?.key === person.role && person.branchId !== null ? person.branchId : null;
  const limit =
    startsOn && startsOn.length === 10 ? addDays(startsOn, COVER_MOST_DAYS - 1) : undefined;
  const duration = limit && endsOn ? daysBetween(startsOn, endsOn) + 1 : 0;
  const dateError =
    duration < 1 && startsOn && endsOn
      ? "آخر يوم قبل أول يوم"
      : duration > COVER_MOST_DAYS
        ? `أطول تغطية ${COVER_MOST_DAYS} يوماً`
        : undefined;
  const valid =
    role &&
    selected.length === ids.length &&
    ids.length > 0 &&
    ids.length <= COVER_MOST_BRANCHES &&
    !selected.some((b) => b.id === unchanged) &&
    startsOn >= isoDate() &&
    duration > 0 &&
    duration <= COVER_MOST_DAYS &&
    reason.trim().length >= 3 &&
    !save.isPending;
  if (mayRead && (directory.isError || !directory.data)) {
    return <ListState query={directory} empty emptyText="لا فروع متاحة." />;
  }
  if (!branches.length) {
    return (
      <Notice tone="warn">
        {mayRead
          ? "لا توجد فروع فعّالة ضمن نطاقك."
          : "اختيار فرع يتطلب صلاحية رؤية الفروع والمحطات."}
      </Notice>
    );
  }
  return (
    <form
      className="grid min-w-0 gap-4"
      onKeyDown={(event) => {
        if (
          event.key === "Enter" &&
          event.target instanceof HTMLInputElement &&
          event.target.type === "search"
        ) {
          event.preventDefault();
        }
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid || !role) return;
        save.mutate(
          {
            userId: person.id,
            role: role.key,
            branchIds: ids,
            startsOn,
            endsOn,
            reason: reason.trim(),
          },
          { onSuccess: onClose },
        );
      }}
    >
      <SelectField
        label="بأي دور يعمل هناك"
        value={role?.key ?? ""}
        required
        error={errors.role ?? errors.userId}
        hint={role?.hint}
        onChange={(e) => {
          const next = e.target.value;
          setKey(next);
          if (next === person.role) setIds(ids.filter((id) => id !== person.branchId));
        }}
      >
        <ChooseOption />
        {roles.map((r) => (
          <option key={r.key} value={r.key}>
            {r.label}
          </option>
        ))}
      </SelectField>
      <BranchChecks branches={branches} selected={ids} unchanged={unchanged} onChange={setIds} />
      {errors.branchIds && <Notice tone="bad">{errors.branchIds}</Notice>}
      {selected.length !== ids.length && (
        <Notice tone="warn">
          تغيّرت الفروع المتاحة.{" "}
          <Button variant="quiet" onClick={() => setIds([])}>
            امسح الاختيارات
          </Button>
        </Notice>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <DateField
          label="من يوم"
          name="startsOn"
          value={startsOn}
          min={isoDate()}
          onChange={(event) => setStart(event.target.value)}
          required
          error={errors.startsOn}
        />
        <DateField
          label="آخر يوم"
          name="endsOn"
          min={startsOn || isoDate()}
          max={limit}
          value={endsOn}
          onChange={(event) => setEnd(event.target.value)}
          required
          error={dateError ?? errors.endsOn}
          hint={limit ? `حتى ${dayText(limit)} بحد أقصى، ويشمل آخر يوم.` : undefined}
        />
      </div>
      <TextField
        label="لماذا"
        name="reason"
        placeholder="مثال: إجازة محاسب الفرع"
        maxLength={200}
        minLength={3}
        required
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        error={
          errors.reason ??
          (reason && reason.trim().length < 3 ? "اكتب السبب بثلاثة أحرف على الأقل" : undefined)
        }
      />
      {role && (
        <Preview
          role={role}
          branches={selected}
          duration={dateError ? 0 : duration}
          person={person}
        />
      )}
      <DialogEnd>
        <FormError error={save.error} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            رجوع
          </Button>
          <Button type="submit" disabled={!valid} busy={save.isPending}>
            أعطِ التغطية
          </Button>
        </div>
      </DialogEnd>
    </form>
  );
}

function BranchChecks({
  branches,
  selected,
  unchanged,
  onChange,
}: {
  branches: BranchChoice[];
  selected: number[];
  unchanged: number | null;
  onChange: (ids: number[]) => void;
}) {
  const [text, setText] = useState("");
  const term = placeKey(text);
  const shown = branches.filter((b) => !term || placeKey(b.name).includes(term));
  return (
    <fieldset className="min-w-0 rounded-control border border-line px-3 pb-2">
      <legend className="px-1 font-semibold">
        في أي فرع · {formatNumber(selected.length)} من {COVER_MOST_BRANCHES} كحد أقصى
      </legend>
      {branches.length > 8 && (
        <div className="my-2">
          <SearchInput label="اسم الفرع" value={text} onChange={setText} />
        </div>
      )}
      {branches.some((b) => b.id === unchanged) && (
        <p className="text-sm text-muted">لا تغطية في فرعه الأصلي بالدور نفسه.</p>
      )}
      {shown.length === 0 && <p role="status">لا يوجد فرع مطابق.</p>}
      <div className="grid max-h-52 gap-x-4 overflow-y-auto wrap-anywhere sm:grid-cols-2">
        {shown.map(({ id, name }) => {
          const checked = selected.includes(id);
          return (
            <CheckLine
              key={id}
              checked={checked}
              disabled={id === unchanged || (!checked && selected.length >= COVER_MOST_BRANCHES)}
              onChange={(on) =>
                onChange(on ? [...selected, id] : selected.filter((other) => other !== id))
              }
            >
              {name}
            </CheckLine>
          );
        })}
      </div>
    </fieldset>
  );
}

function Preview({
  role,
  branches,
  duration,
  person,
}: {
  role: Role;
  branches: BranchChoice[];
  duration: number;
  person: User;
}) {
  return (
    <section
      aria-label="معاينة التغطية"
      className="space-y-2 rounded-control bg-brand-tint p-4 text-sm wrap-anywhere"
    >
      <h3 className="font-semibold text-link">
        {role.label} {duration > 0 && `· المدة بالأيام ${formatNumber(duration)}`}
      </h3>
      <p>{branches.length ? branches.map((b) => b.name).join("، ") : "اختر فرعاً للتغطية."}</p>
      <details>
        <summary className="cursor-pointer py-1 font-semibold">
          صلاحيات التغطية ({formatNumber(role.permissions.length)})
        </summary>
        <ul className="mt-2 list-inside list-disc sm:columns-2">
          {role.permissions.map((p) => (
            <li key={p}>{PERMISSION_LABELS[p]}</li>
          ))}
        </ul>
      </details>
      {role.requiresMfa && <p>التحقق بخطوتين إلزامي لهذا الدور.</p>}
      {role.requiresMfa && !person.requiresMfa && (
        <p>إن كنت أصدرت كلمة سره أو أعدت ضبط التحقق، فليمنحه التغطية مسؤول آخر.</p>
      )}
    </section>
  );
}
