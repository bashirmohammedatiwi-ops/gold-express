"use client";

import {
  type Branch,
  can,
  GRANTABLE_ROLES,
  type Region,
  ROLE_HINTS,
  ROLE_LABELS,
  ROLE_SCOPES,
  ROLES,
  type Role,
  requiresMfa,
  SCOPE_LABELS,
  type Scope,
  type User,
  type UserWithPassword,
} from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, Suspense, useEffect, useState } from "react";
import {
  Badge,
  Button,
  CopyButton,
  Dialog,
  FilterSelect,
  FormError,
  fieldErrors,
  ListState,
  LoadMore,
  Notice,
  PageHeader,
  Panel,
  SearchInput,
  SelectField,
  Table,
  TextField,
} from "@/components/ui";
import { api, queryString } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { branchesQuery, regionsQuery, useMe, usersQuery, useSave } from "@/lib/queries";

export default function UsersPage() {
  return (
    <Suspense>
      <Users />
    </Suspense>
  );
}

function Users() {
  const me = useMe();
  const canWrite = can(me.role, "users.write");
  const router = useRouter();
  const params = useSearchParams();
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);

  // الفلاتر في العنوان، فيمكن فتحها من شاشة أخرى أو إرسال الرابط لزميل
  const filters = {
    role: params.get("role") ?? "",
    branchId: params.get("branchId") ?? "",
    status: params.get("status") ?? "",
  };
  const setFilter = (change: Partial<typeof filters>) =>
    router.replace(`/users${queryString({ ...filters, ...change })}`, { scroll: false });

  const query = useInfiniteQuery({
    ...usersQuery({ ...filters, q: debounced }),
    placeholderData: keepPreviousData,
  });
  const branches = useQuery(branchesQuery);
  const regions = useQuery(regionsQuery);
  const users = query.data?.pages.flatMap((page) => page.items) ?? [];
  const [open, setOpen] = useState<"new" | User>();
  const [issued, setIssued] = useState<UserWithPassword>();

  return (
    <>
      <PageHeader title="المستخدمون" description="الدور يحدد ما يفعله الشخص، والنطاق يحدد ما يراه.">
        {canWrite && (
          <Button onClick={() => setOpen("new")}>
            <Plus aria-hidden className="size-4" />
            مستخدم جديد
          </Button>
        )}
      </PageHeader>
      <Panel>
        <div className="flex flex-wrap gap-2 border-b border-line p-3">
          <SearchInput label="الاسم أو رقم الموبايل" value={search} onChange={setSearch} />
          <FilterSelect
            label="الدور"
            value={filters.role}
            onChange={(event) => setFilter({ role: event.target.value })}
          >
            <option value="">كل الأدوار</option>
            {ROLES.map((role) => (
              <option key={role} value={role}>
                {ROLE_LABELS[role]}
              </option>
            ))}
          </FilterSelect>
          {(branches.data?.length ?? 0) > 1 && (
            <FilterSelect
              label="الفرع"
              value={filters.branchId}
              onChange={(event) => setFilter({ branchId: event.target.value })}
            >
              <option value="">كل الفروع</option>
              {branches.data?.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </FilterSelect>
          )}
          <FilterSelect
            label="الحالة"
            value={filters.status}
            onChange={(event) => setFilter({ status: event.target.value })}
            className="sm:w-36!"
          >
            <option value="">كل الحالات</option>
            <option value="active">فعال</option>
            <option value="inactive">متوقف</option>
          </FilterSelect>
        </div>
        {users.length > 0 && (
          <Table head={["الاسم", "الدور", "النطاق", "التحقق بخطوتين", "آخر دخول", "الحالة", ""]}>
            {users.map((user) => (
              <tr key={user.id}>
                <td>
                  <span className="block font-medium">{user.fullName}</span>
                  <span dir="ltr" className="text-xs text-muted tabular-nums">
                    {user.phone}
                  </span>
                </td>
                <td className="whitespace-nowrap">{ROLE_LABELS[user.role]}</td>
                <td>{user.branchName ?? user.regionName ?? SCOPE_LABELS.company}</td>
                <td>
                  {user.mfaEnabled ? (
                    <Badge tone="good">مفعّل</Badge>
                  ) : requiresMfa(user.role) ? (
                    <Badge tone="warn">بانتظار الإعداد</Badge>
                  ) : (
                    <span className="text-xs text-muted">غير مطلوب</span>
                  )}
                </td>
                <td className="text-xs whitespace-nowrap text-muted">
                  {user.lastLoginAt ? formatDateTime(user.lastLoginAt) : "لم يدخل بعد"}
                </td>
                <td>
                  {user.isActive ? (
                    <Badge tone="good">فعال</Badge>
                  ) : (
                    <Badge tone="bad">متوقف</Badge>
                  )}
                </td>
                <td className="text-end">
                  {user.manageable && (
                    <Button
                      variant="quiet"
                      className="h-8! px-2!"
                      aria-label={`تعديل ${user.fullName}`}
                      onClick={() => setOpen(user)}
                    >
                      <Pencil aria-hidden className="size-4" />
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
        <ListState
          query={query}
          empty={users.length === 0}
          emptyText="لا يوجد مستخدم بهذا البحث."
        />
        <LoadMore query={query} />
      </Panel>
      {open && (
        <UserDialog
          user={open === "new" ? null : open}
          defaultBranchId={filters.branchId}
          branches={branches.data ?? []}
          regions={regions.data ?? []}
          onClose={() => setOpen(undefined)}
          onIssued={(result) => {
            setOpen(undefined);
            setIssued(result);
          }}
        />
      )}
      {issued && <PasswordDialog issued={issued} onClose={() => setIssued(undefined)} />}
    </>
  );
}

function UserDialog({
  user,
  defaultBranchId,
  branches,
  regions,
  onClose,
  onIssued,
}: {
  user: User | null;
  defaultBranchId: string;
  branches: Branch[];
  regions: Region[];
  onClose: () => void;
  onIssued: (result: UserWithPassword) => void;
}) {
  const me = useMe();
  const roles = GRANTABLE_ROLES[me.role];
  // مدير الفرع لا يرى خيار الإقليم أو الشركة أصلاً، والسيرفر يرفضهما على كل حال
  const allowedScopes = (role: Role) =>
    ROLE_SCOPES[role].filter(
      (scope) =>
        me.scope === "company" ||
        scope === "branch" ||
        (me.scope === "region" && scope === "region"),
    );
  const firstRole = user?.role ?? (roles.includes("courier") ? "courier" : (roles[0] ?? "courier"));
  const [role, setRole] = useState<Role>(firstRole);
  const [scope, setScope] = useState<Scope>(user?.scope ?? allowedScopes(firstRole)[0] ?? "branch");
  const scopes = allowedScopes(role);

  const save = useSave(
    async (form: { fullName: string; phone: string; isActive: boolean; placement: object }) => {
      const { placement, isActive, ...fields } = form;
      if (user) {
        await api<User>(`/users/${user.id}`, { method: "PATCH", body: form });
        return null;
      }
      return api<UserWithPassword>("/users", { method: "POST", body: { ...fields, ...placement } });
    },
  );
  const reset = useSave((what: "reset-password" | "reset-mfa") =>
    api<User | UserWithPassword>(`/users/${user?.id}/${what}`, { method: "POST" }),
  );
  const raw = fieldErrors(save.error);
  // عند التعديل تصل أخطاء الدور والنطاق تحت placement
  const errorOf = (name: string) => raw[name] ?? raw[`placement.${name}`];

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const numberOrNull = (name: string) => (data.get(name) ? Number(data.get(name)) : null);
    save.mutate(
      {
        fullName: String(data.get("fullName")),
        phone: String(data.get("phone")),
        isActive: data.get("isActive") !== "false",
        placement: {
          role,
          scope,
          regionId: scope === "region" ? numberOrNull("regionId") : null,
          branchId: scope === "branch" ? numberOrNull("branchId") : null,
        },
      },
      { onSuccess: (result) => (result ? onIssued(result) : onClose()) },
    );
  };

  return (
    <Dialog title={user ? user.fullName : "مستخدم جديد"} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="الاسم الكامل"
          name="fullName"
          defaultValue={user?.fullName}
          required
          error={errorOf("fullName")}
        />
        <TextField
          label="رقم الموبايل"
          name="phone"
          type="tel"
          dir="ltr"
          defaultValue={user?.phone}
          placeholder="0770 123 4567"
          required
          error={errorOf("phone")}
          hint="يدخل به إلى النظام"
        />
        <div className="sm:col-span-2">
          <SelectField
            label="الدور"
            value={role}
            onChange={(event) => {
              const next = event.target.value as Role;
              setRole(next);
              if (!allowedScopes(next).includes(scope)) {
                setScope(allowedScopes(next)[0] ?? "branch");
              }
            }}
            error={errorOf("role")}
            hint={ROLE_HINTS[role]}
          >
            {roles.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </SelectField>
        </div>
        {scopes.length > 1 && (
          <SelectField
            label="النطاق"
            value={scope}
            onChange={(event) => setScope(event.target.value as Scope)}
            error={errorOf("scope")}
          >
            {scopes.map((s) => (
              <option key={s} value={s}>
                {SCOPE_LABELS[s]}
              </option>
            ))}
          </SelectField>
        )}
        {scope === "region" && (
          <SelectField
            label="الإقليم"
            name="regionId"
            defaultValue={user?.regionId ?? ""}
            required
            error={errorOf("regionId")}
          >
            <option value="" disabled>
              اختر
            </option>
            {regions.map((region) => (
              <option key={region.id} value={region.id}>
                {region.name}
              </option>
            ))}
          </SelectField>
        )}
        {scope === "branch" && (
          <SelectField
            label="الفرع"
            name="branchId"
            defaultValue={
              user?.branchId ?? (branches.length === 1 ? branches[0]?.id : defaultBranchId)
            }
            required
            error={errorOf("branchId")}
          >
            <option value="" disabled>
              اختر
            </option>
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </SelectField>
        )}
        {user && (
          <SelectField
            label="الحالة"
            name="isActive"
            defaultValue={String(user.isActive)}
            hint="الإيقاف يخرجه من كل أجهزته فوراً."
          >
            <option value="true">فعال</option>
            <option value="false">متوقف</option>
          </SelectField>
        )}
        <div className="flex flex-col gap-4 sm:col-span-2">
          <FormError error={save.error ?? reset.error} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              إلغاء
            </Button>
            <Button type="submit" busy={save.isPending}>
              {user ? "حفظ التعديل" : "إضافة المستخدم"}
            </Button>
          </div>
        </div>
      </form>
      {user && (
        <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-line pt-5">
          <Button
            variant="secondary"
            busy={reset.isPending}
            onClick={() =>
              reset.mutate("reset-password", {
                onSuccess: (result) => onIssued(result as UserWithPassword),
              })
            }
          >
            إصدار كلمة سر مؤقتة
          </Button>
          {user.mfaEnabled && (
            <Button
              variant="danger"
              busy={reset.isPending}
              onClick={() => reset.mutate("reset-mfa", { onSuccess: onClose })}
            >
              ضاع هاتفه: أعد ضبط الخطوتين
            </Button>
          )}
          <p className="w-full text-xs text-muted">كلاهما يخرجه من كل أجهزته، ويُسجل باسمك.</p>
        </div>
      )}
    </Dialog>
  );
}

function PasswordDialog({ issued, onClose }: { issued: UserWithPassword; onClose: () => void }) {
  const { user, temporaryPassword } = issued;
  return (
    <Dialog
      title="كلمة السر المؤقتة"
      description={`سلّمها إلى ${user.fullName} بنفسك.`}
      dismissable={false}
      onClose={onClose}
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3 rounded-lg bg-page p-4">
          <code dir="ltr" className="text-xl font-semibold tracking-wide">
            {temporaryPassword}
          </code>
          <CopyButton text={temporaryPassword} />
        </div>
        <Notice tone="warn">
          لا تظهر مرة ثانية. عند أول دخول برقم <bdi dir="ltr">{user.phone}</bdi> يختار كلمة سر خاصة
          به
          {requiresMfa(user.role) ? "، ثم يفعّل التحقق بخطوتين" : ""}.
        </Notice>
        <Button onClick={onClose}>سلّمتها، إغلاق</Button>
      </div>
    </Dialog>
  );
}
