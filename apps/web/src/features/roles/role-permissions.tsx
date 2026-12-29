import {
  PERMISSION_LABELS,
  PERMISSIONS,
  type Permission,
  SENSITIVE_PERMISSIONS,
  SYSTEM_PERMISSION,
} from "@dahab/shared";
import clsx from "clsx";
import { ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Button, CheckLine, TextField } from "@/components/ui";
import { formatNumber } from "@/lib/format";

const editable = PERMISSIONS.filter((p) => p !== SYSTEM_PERMISSION);
const views = {
  all: "الكل",
  granted: "الممنوحة",
  missing: "غير الممنوحة",
  sensitive: "الحساسة",
  changed: "التعديلات",
};
type View = keyof typeof views;

function searchKey(text: string) {
  return text
    .toLowerCase()
    .replace(/[\u0640\u064B-\u065F\u0670]/g, "")
    .replace(/[إأآٱ]/g, "ا")
    .replace(/[ىی]/g, "ي")
    .replace(/ة/g, "ه");
}

export function RolePermissions({
  original,
  chosen,
  onChange,
  error,
}: {
  original: Permission[] | undefined;
  chosen: Permission[];
  onChange: (next: Permission[]) => void;
  error: string | undefined;
}) {
  const [query, setQuery] = useState("");
  const [view, setView] = useState<View>("all");
  const words = searchKey(query).trim().split(/\s+/);
  const matches = editable.filter((p) => {
    const text = searchKey(PERMISSION_LABELS[p]);
    return words.every((word) => text.includes(word) || p.includes(word));
  });
  const changed = (p: Permission) => original && original.includes(p) !== chosen.includes(p);
  const groups = {
    all: matches,
    granted: matches.filter((p) => chosen.includes(p)),
    missing: matches.filter((p) => !chosen.includes(p)),
    sensitive: matches.filter((p) => SENSITIVE_PERMISSIONS.includes(p)),
    changed: matches.filter(changed),
  };
  const shown = groups[view];
  const filtered = query !== "" || view !== "all";
  const total = editable.filter((p) => chosen.includes(p)).length;
  return (
    <fieldset className="min-w-0 space-y-3">
      <legend className="mb-2 w-full font-semibold">ماذا يستطيع</legend>
      <div className="grid gap-3 rounded-panel border border-line bg-sand p-3">
        <TextField
          type="search"
          label="بحث في الصلاحيات"
          placeholder="اسم الصلاحية أو رمزها"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.preventDefault();
          }}
        />
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(views) as View[]).map((key) =>
            key === "changed" && !original ? null : (
              <Button
                key={key}
                variant={view === key ? "primary" : "quiet"}
                className="px-2 text-sm"
                aria-pressed={view === key}
                onClick={() => setView(key)}
              >
                {views[key]}
                <span className="tabular-nums">{formatNumber(groups[key].length)}</span>
              </Button>
            ),
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status" className="text-sm">
            <strong>
              المحدّد للدور {formatNumber(total)} من {formatNumber(editable.length)}
            </strong>
            {filtered && <> · المعروض {formatNumber(shown.length)}</>}
          </p>
          {filtered && (
            <Button
              variant="secondary"
              onClick={() => {
                setView("all");
                setQuery("");
              }}
            >
              مسح التصفية
            </Button>
          )}
        </div>
        <p className="flex items-center gap-2 text-sm text-muted">
          <ShieldCheck aria-hidden className="size-4 shrink-0 text-link" />
          الصلاحيات بهذه العلامة تُلزم الدور بالتحقق بخطوتين.
        </p>
      </div>
      {shown.length === 0 && (
        <p className="py-3 text-center text-muted">
          {view === "changed" && !query.trim()
            ? "لم تتغير صلاحيات الدور."
            : "لا توجد صلاحيات مطابقة."}
        </p>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        {shown.map((p) => {
          const checked = chosen.includes(p);
          return (
            <div
              key={p}
              className={clsx(
                "flex items-center justify-between gap-2 rounded-control border px-3 py-1 text-sm",
                checked ? "border-transparent bg-brand-tint" : "border-line",
              )}
            >
              <CheckLine
                checked={checked}
                onChange={(on) =>
                  onChange(on ? [...chosen, p] : chosen.filter((other) => other !== p))
                }
              >
                {PERMISSION_LABELS[p]}
              </CheckLine>
              {changed(p) && (
                <span
                  className={clsx("shrink-0 text-xs font-bold", checked ? "text-link" : "text-bad")}
                >
                  {checked ? "ستُمنح" : "ستُسحب"}
                </span>
              )}
              {SENSITIVE_PERMISSIONS.includes(p) && (
                <ShieldCheck aria-label="صلاحية حساسة" className="size-4 shrink-0 text-link" />
              )}
            </div>
          );
        })}
      </div>
      {error && <p className="text-xs text-bad">{error}</p>}
    </fieldset>
  );
}
