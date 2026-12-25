"use client";

import { type Branch, can, GOVERNORATES, type Governorate, type Region } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import {
  Badge,
  Button,
  Dialog,
  FilterSelect,
  FormError,
  fieldErrors,
  ListState,
  PageHeader,
  Panel,
  SearchInput,
  SelectField,
  Table,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { branchesQuery, regionsQuery, useMe, useSave } from "@/lib/queries";

export default function BranchesPage() {
  const me = useMe();
  const canWrite = can(me.role, "branches.write");
  const seesUsers = can(me.role, "users.read");
  const query = useQuery(branchesQuery);
  const regions = useQuery(regionsQuery);
  const [search, setSearch] = useState("");
  const [region, setRegion] = useState("");
  const [open, setOpen] = useState<"new" | "regions" | Branch>();

  const needle = search.trim().toLowerCase();
  const shown = (query.data ?? []).filter(
    (b) =>
      (!region || String(b.regionId) === region) &&
      [b.name, b.code, GOVERNORATES[b.governorate], b.managerName ?? ""].some((text) =>
        text.toLowerCase().includes(needle),
      ),
  );

  return (
    <>
      <PageHeader
        title="الفروع"
        description={canWrite ? "فتح فرع جديد يصير من هنا، بلا برمجة." : "الفروع ضمن نطاقك."}
      >
        {canWrite && (
          <>
            <Button variant="secondary" onClick={() => setOpen("regions")}>
              الأقاليم
            </Button>
            <Button onClick={() => setOpen("new")}>
              <Plus aria-hidden className="size-4" />
              فرع جديد
            </Button>
          </>
        )}
      </PageHeader>
      <Panel>
        <div className="flex flex-wrap gap-2 border-b border-line p-3">
          <SearchInput label="اسم الفرع أو رمزه أو مديره" value={search} onChange={setSearch} />
          {(regions.data?.length ?? 0) > 1 && (
            <FilterSelect
              label="الإقليم"
              value={region}
              onChange={(event) => setRegion(event.target.value)}
            >
              <option value="">كل الأقاليم</option>
              {regions.data?.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </FilterSelect>
          )}
        </div>
        {shown.length > 0 && (
          <Table head={["الفرع", "المحافظة", "الإقليم", "المدير", "الفريق", "الحالة", ""]}>
            {shown.map((b) => (
              <tr key={b.id}>
                <td>
                  <span className="font-medium">{b.name}</span>
                  <span className="ms-2 text-xs text-muted">{b.code}</span>
                </td>
                <td>{GOVERNORATES[b.governorate]}</td>
                <td>{b.regionName ?? <span className="text-muted">بلا إقليم</span>}</td>
                <td>{b.managerName ?? <Badge tone="warn">بلا مدير</Badge>}</td>
                <td className="tabular-nums">
                  {seesUsers ? (
                    <Link
                      href={`/users?branchId=${b.id}`}
                      className="underline decoration-line underline-offset-4 hover:decoration-ink"
                    >
                      {formatNumber(b.staffCount)}
                    </Link>
                  ) : (
                    formatNumber(b.staffCount)
                  )}
                </td>
                <td>
                  {b.isActive ? <Badge tone="good">يعمل</Badge> : <Badge tone="bad">متوقف</Badge>}
                </td>
                <td className="text-end">
                  {canWrite && (
                    <Button
                      variant="quiet"
                      className="h-8! px-2!"
                      aria-label={`تعديل ${b.name}`}
                      onClick={() => setOpen(b)}
                    >
                      <Pencil aria-hidden className="size-4" />
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
        <ListState query={query} empty={shown.length === 0} emptyText="لا يوجد فرع بهذا البحث." />
      </Panel>
      {open === "regions" && (
        <RegionsDialog regions={regions.data ?? []} onClose={() => setOpen(undefined)} />
      )}
      {open !== undefined && open !== "regions" && (
        <BranchDialog
          branch={open === "new" ? null : open}
          regions={regions.data ?? []}
          onClose={() => setOpen(undefined)}
        />
      )}
    </>
  );
}

function BranchDialog({
  branch,
  regions,
  onClose,
}: {
  branch: Branch | null;
  regions: Region[];
  onClose: () => void;
}) {
  const save = useSave((body: object) =>
    api(branch ? `/branches/${branch.id}` : "/branches", {
      method: branch ? "PATCH" : "POST",
      body,
    }),
  );
  const errors = fieldErrors(save.error);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const { regionId, isActive, ...fields } = Object.fromEntries(new FormData(event.currentTarget));
    save.mutate(
      {
        ...fields,
        regionId: regionId ? Number(regionId) : null,
        ...(branch ? { isActive: isActive === "true" } : {}),
      },
      { onSuccess: onClose },
    );
  };
  return (
    <Dialog title={branch ? `تعديل ${branch.name}` : "فرع جديد"} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="اسم الفرع"
          name="name"
          defaultValue={branch?.name}
          required
          error={errors.name}
        />
        <TextField
          label="الرمز"
          name="code"
          dir="ltr"
          defaultValue={branch?.code}
          placeholder="NJF"
          required
          error={errors.code}
          hint="يظهر على ملصق الشحنة"
        />
        <SelectField
          label="المحافظة"
          name="governorate"
          defaultValue={branch?.governorate ?? ""}
          required
          error={errors.governorate}
        >
          <option value="" disabled>
            اختر
          </option>
          {(Object.entries(GOVERNORATES) as [Governorate, string][]).map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="الإقليم"
          name="regionId"
          defaultValue={branch?.regionId ?? ""}
          error={errors.regionId}
        >
          <option value="">بلا إقليم</option>
          {regions
            .filter((r) => r.isActive || r.id === branch?.regionId)
            .map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
        </SelectField>
        <TextField
          label="الهاتف (اختياري)"
          name="phone"
          dir="ltr"
          defaultValue={branch?.phone ?? ""}
          error={errors.phone}
        />
        <TextField
          label="العنوان (اختياري)"
          name="address"
          defaultValue={branch?.address ?? ""}
          error={errors.address}
        />
        {branch && (
          <div className="sm:col-span-2">
            <SelectField
              label="الحالة"
              name="isActive"
              defaultValue={String(branch.isActive)}
              hint="إيقاف الفرع يخرج موظفيه من النظام فوراً حتى يعود للعمل."
            >
              <option value="true">يعمل</option>
              <option value="false">متوقف</option>
            </SelectField>
          </div>
        )}
        <div className="flex flex-col gap-4 sm:col-span-2">
          <FormError error={save.error} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              إلغاء
            </Button>
            <Button type="submit" busy={save.isPending}>
              {branch ? "حفظ التعديل" : "فتح الفرع"}
            </Button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}

function RegionsDialog({ regions, onClose }: { regions: Region[]; onClose: () => void }) {
  const add = useSave((name: string) => api("/regions", { method: "POST", body: { name } }));
  return (
    <Dialog
      title="الأقاليم"
      description="الإقليم يجمع عدة فروع تحت مدير واحد، وهو اختياري."
      onClose={onClose}
    >
      <ul className="mb-5 divide-y divide-line rounded-lg border border-line">
        {regions.map((region) => (
          <RegionRow key={region.id} region={region} />
        ))}
        {regions.length === 0 && <li className="p-4 text-sm text-muted">لا توجد أقاليم بعد.</li>}
      </ul>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          add.mutate(String(new FormData(form).get("name")), { onSuccess: () => form.reset() });
        }}
        className="flex flex-col gap-3"
      >
        <TextField label="إقليم جديد" name="name" required error={fieldErrors(add.error).name} />
        <FormError error={add.error} />
        <Button type="submit" busy={add.isPending} className="self-end">
          إضافة
        </Button>
      </form>
    </Dialog>
  );
}

function RegionRow({ region }: { region: Region }) {
  const [editing, setEditing] = useState(false);
  const rename = useSave((name: string) =>
    api(`/regions/${region.id}`, { method: "PATCH", body: { name } }),
  );
  if (!editing) {
    return (
      <li className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
        <span>
          {region.name}
          <span className="ms-2 text-xs text-muted">
            الفروع: {formatNumber(region.branchCount)}
          </span>
        </span>
        <Button
          variant="quiet"
          className="h-8! px-2!"
          aria-label={`تعديل ${region.name}`}
          onClick={() => setEditing(true)}
        >
          <Pencil aria-hidden className="size-4" />
        </Button>
      </li>
    );
  }
  return (
    <li className="p-3">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          rename.mutate(String(new FormData(event.currentTarget).get("name")), {
            onSuccess: () => setEditing(false),
          });
        }}
        className="flex items-end gap-2"
      >
        <div className="flex-1">
          <TextField
            label="اسم الإقليم"
            name="name"
            defaultValue={region.name}
            autoFocus
            required
            error={fieldErrors(rename.error).name}
          />
        </div>
        <Button type="submit" busy={rename.isPending}>
          حفظ
        </Button>
      </form>
      <FormError error={rename.error} />
    </li>
  );
}
