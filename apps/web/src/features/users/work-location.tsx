import { can, type Role, SCOPE_LABELS, type Scope, type User } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ChooseOption, NamedOptions } from "@/components/choices";
import { SelectField } from "@/components/ui";
import { branchesQuery, regionsQuery, stationsQuery, useMe } from "@/lib/queries";

type Place = { id: number; name: string };
const withState = (item: Place & { isActive: boolean }): Place =>
  item.isActive === false ? { id: item.id, name: `${item.name} (متوقف حاليًا)` } : item;
type Props = {
  scope: Scope;
  role: Role;
  user: User | null;
  defaultBranchId: string;
  errorOf: (name: string) => string | undefined;
};

function current(user: User) {
  if (user.scope === "branch")
    return [
      user.branchName ?? "الفرع الحالي",
      user.stationName ?? (user.stationId ? "المحطة الحالية" : "مقر الفرع"),
    ].join(" · ");
  if (user.scope === "region") return user.regionName ?? "الإقليم الحالي";
  return SCOPE_LABELS.company;
}

/** من دون دليل الفروع يكفي موقع الحساب نفسه. رقم وارد في الرابط لا يثبت مكان العمل. */
function fallback(
  id: number | null | undefined,
  name: string | null | undefined,
  label: string,
): Place[] {
  return id ? [{ id, name: name || label }] : [];
}

export function WorkLocation({ scope, role, user, defaultBranchId, errorOf }: Props) {
  const me = useMe();
  const canRead = can(me, "branches.read");
  const isBranch = scope === "branch";
  const isRegion = scope === "region";
  const branches = useQuery({ ...branchesQuery, enabled: canRead && isBranch });
  const regions = useQuery({ ...regionsQuery, enabled: canRead && isRegion });
  const sameRole = user?.role === role.key;
  const initialBranch = user?.branchId ?? me.branchId;
  const initialRegion = (sameRole ? user?.regionId : null) ?? me.regionId;
  const [chosen, setChosen] = useState(
    String(isBranch ? (initialBranch ?? (canRead ? defaultBranchId : "")) : (initialRegion ?? "")),
  );
  const [stationId, setStation] = useState(String(user?.stationId ?? ""));
  const directory = isBranch ? branches : regions;
  // فشل التحديث لا يلغي آخر اختيار حمّلناه بصلاحية سارية.
  const ready = canRead && directory.data !== undefined;
  const known = isBranch
    ? fallback(initialBranch, user?.branchName ?? me.branchName, "الفرع الحالي")
    : fallback(
        initialRegion,
        (sameRole ? user?.regionName : null) ?? me.regionName,
        "الإقليم الحالي",
      );
  const places = !ready
    ? known
    : isBranch
      ? (branches.data ?? [])
          .filter(
            (b) =>
              me.scope === "company" ||
              (me.scope === "region" ? b.regionId === me.regionId : b.id === me.branchId),
          )
          .map(withState)
      : (regions.data ?? [])
          .filter(
            (r) =>
              (me.scope === "company" || r.id === me.regionId) &&
              (r.isActive || (sameRole && user?.regionId === r.id)),
          )
          .map(withState);
  const selected = places.find((p) => String(p.id) === chosen);
  const stations = useQuery({ ...stationsQuery, enabled: canRead && isBranch && !!selected });
  const original = selected && selected.id === user?.branchId ? user : null;
  const options =
    canRead && stations.data !== undefined
      ? stations.data
          .filter(
            (s) => s.branchId === selected?.id && (s.isActive || s.id === original?.stationId),
          )
          .map(withState)
      : [];
  const station =
    options.find((s) => String(s.id) === stationId) ??
    (stationId && original?.stationId && String(original.stationId) === stationId
      ? { id: original.stationId, name: original.stationName ?? "المحطة الحالية" }
      : null);
  const stopped =
    isRegion && ready && regions.data?.some((r) => r.id === selected?.id && !r.isActive);
  const name = isBranch ? "branchId" : "regionId";
  const location =
    scope === "company"
      ? SCOPE_LABELS.company
      : !selected
        ? null
        : isBranch
          ? [selected.name, station?.name ?? (stationId ? "اختر المحطة" : "مقر الفرع")].join(" · ")
          : selected.name;
  const changed =
    user &&
    (role.key !== user.role ||
      user.scope !== scope ||
      (isBranch && (selected?.id !== user.branchId || (station?.id ?? null) !== user.stationId)) ||
      (isRegion && selected?.id !== user.regionId));

  return (
    <>
      {stopped && <input type="hidden" name="stoppedRegion" value={selected?.id} />}
      {scope !== "company" && (
        <SelectField
          label={isBranch ? "الفرع" : "الإقليم"}
          name={name}
          value={selected?.id ?? ""}
          required
          onChange={(e) => {
            const id = e.target.value;
            setChosen(id);
            setStation(id === String(user?.branchId) ? String(user?.stationId ?? "") : "");
          }}
          error={errorOf(name)}
          hint={
            !canRead
              ? "لا تملك صلاحية تصفح الفروع والمحطات."
              : directory.isError
                ? "تعذّر تحميل المواقع. أعد فتح النافذة للمحاولة."
                : directory.isPending
                  ? "جارٍ تحميل المواقع…"
                  : stopped
                    ? "الإقليم الحالي متوقف. اختر إقليمًا فعالًا عند نقل الموظف."
                    : undefined
          }
        >
          <ChooseOption />
          <NamedOptions items={places} />
        </SelectField>
      )}
      {isBranch &&
        selected &&
        (stationId && !station ? (
          <SelectField
            label="المحطة"
            required
            value=""
            onChange={(e) => setStation(e.target.value === "branch" ? "" : e.target.value)}
            error="لم تعد المحطة متاحة. اختر مقر الفرع أو محطة أخرى."
          >
            <ChooseOption />
            <option value="branch">مقر الفرع</option>
            <NamedOptions items={options} />
          </SelectField>
        ) : station && !options.some((s) => s.id === station.id) ? (
          <div className="min-w-0 text-sm text-muted">
            <input type="hidden" name="stationId" value={station.id} />
            المحطة الحالية · {station.name}. يبقى الارتباط بها محفوظًا.
          </div>
        ) : options.length > 0 ? (
          <SelectField
            label="المحطة (اختياري)"
            name="stationId"
            value={station?.id ?? ""}
            onChange={(e) => setStation(e.target.value)}
            error={errorOf("stationId")}
            hint={stations.isError ? "تعذّر تحديث المحطات. تظهر آخر قائمة محمّلة." : undefined}
          >
            <option value="">مقر الفرع</option>
            <NamedOptions items={options} />
          </SelectField>
        ) : (
          canRead &&
          stations.isError && (
            <p className="text-sm text-muted">تعذّر تحميل المحطات. أعد فتح النافذة لاختيار محطة.</p>
          )
        ))}
      <section
        aria-label="معاينة مكان العمل"
        aria-live="polite"
        className="grid min-w-0 gap-1 rounded-control bg-sand p-3 text-sm wrap-anywhere sm:col-span-2"
      >
        {changed && (
          <p className="text-muted">
            قبل التعديل · {user.roleLabel} · {current(user)}
          </p>
        )}
        <strong>
          {location
            ? `بعد الحفظ · ${role.label} · ${location}`
            : `اختر ${isBranch ? "الفرع" : "الإقليم"} لإكمال التعيين.`}
        </strong>
        {changed && location && <p>ينهي تغيير التعيين جلسات الموظف عند الحفظ.</p>}
      </section>
    </>
  );
}
