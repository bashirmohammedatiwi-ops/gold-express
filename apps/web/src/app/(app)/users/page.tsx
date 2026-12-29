"use client";

import { can, SCOPE_LABELS, type UserWithPassword } from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { BranchFilter, LabelOptions } from "@/components/choices";
import { FiltersButton } from "@/components/filters-button";
import { Page } from "@/components/page";
import { PasswordDialog } from "@/components/password-dialog";
import {
  Badge,
  Button,
  ButtonLink,
  ListState,
  LoadMore,
  OpenLink,
  Panel,
  SearchInput,
  SelectField,
  Table,
  Toggle,
} from "@/components/ui";
import { UserDialog } from "@/features/users/user-dialog";
import { useFilters, useSearchText } from "@/lib/filters";
import { formatMoment, formatNumber } from "@/lib/format";
import { branchesQuery, rolesQuery, useMe, usersQuery } from "@/lib/queries";

const STATES = { active: "فعال", inactive: "متوقف" };
const PENDING = { mfa: "بانتظار تفعيل الخطوتين", first_login: "لم يدخلوا بعد" };

function RoleFilter({ value, onChange }: { value: string; onChange: (key: string) => void }) {
  const roles = useQuery(rolesQuery);
  return (
    <SelectField label="الدور" value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">كل الأدوار</option>
      {value && !roles.data?.some((r) => r.key === value) && (
        <option value={value}>الدور المحدد</option>
      )}
      {roles.data?.map((role) => (
        <option key={role.key} value={role.key}>
          {role.label}
        </option>
      ))}
    </SelectField>
  );
}

export default function UsersPage() {
  const me = useMe();
  const canWrite = can(me, "users.write");
  const search = useSearchText();
  const [filters, setFilters] = useFilters("role", "branchId", "status", "pending");
  const waiting = search.text.trim() !== search.settled;
  const applied = { ...filters, q: search.settled };
  const query = useInfiniteQuery({ ...usersQuery(applied), enabled: !waiting });
  const roles = useQuery({ ...rolesQuery, enabled: Boolean(filters.role) }).data ?? [];
  const mayReadBranches = can(me, "branches.read");
  const directory = useQuery({
    ...branchesQuery,
    enabled: mayReadBranches && Boolean(filters.branchId),
  });
  const branches = mayReadBranches ? (directory.data ?? []) : [];
  const users = waiting ? [] : (query.data?.pages.flatMap((page) => page.items) ?? []);
  const ready = !waiting && query.isSuccess;
  const active = Object.values(filters).some(Boolean) || Boolean(search.text);
  const reset = () => {
    search.setText("");
    setFilters({ role: "", branchId: "", pending: "", status: "" });
  };
  const [adding, setAdding] = useState(false);
  const [issued, setIssued] = useState<UserWithPassword>();

  return (
    <Page
      title="الموظفون"
      {...(ready && users.length > 0 && { download: { name: "users", filters: applied } })}
      actions={
        canWrite && (
          <Button variant="gold" onClick={() => setAdding(true)}>
            <Plus aria-hidden className="size-4" />
            موظف جديد
          </Button>
        )
      }
    >
      <Panel>
        <div className="flex flex-wrap gap-2.5 border-b border-line p-4">
          <SearchInput
            label="الاسم أو رقم الموبايل"
            value={search.text}
            onChange={search.setText}
          />
          <FiltersButton
            title="من تعرض القائمة؟"
            empty={mayReadBranches ? "بالدور أو الفرع" : "بالدور أو الحالة"}
            chosen={[
              filters.role && (roles.find(({ key }) => key === filters.role)?.label ?? "دور محدد"),
              filters.branchId &&
                (branches.find(({ id }) => String(id) === filters.branchId)?.name ?? "فرع محدد"),
              STATES[filters.status as keyof typeof STATES],
              PENDING[filters.pending as keyof typeof PENDING],
            ]}
          >
            <RoleFilter value={filters.role} onChange={(role) => setFilters({ role })} />
            <BranchFilter
              value={filters.branchId}
              onChange={(branchId) => setFilters({ branchId })}
            />
            <SelectField
              label="الحالة"
              value={filters.status}
              onChange={(event) => setFilters({ status: event.target.value })}
            >
              <option value="">كل الحالات</option>
              <LabelOptions labels={STATES} />
            </SelectField>
            <SelectField
              label="ما لم يكمله"
              value={filters.pending}
              onChange={(event) => setFilters({ pending: event.target.value })}
            >
              <option value="">الكل</option>
              <LabelOptions labels={PENDING} />
            </SelectField>
          </FiltersButton>
          {active && (
            <Button variant="quiet" onClick={reset}>
              مسح البحث والشروط
            </Button>
          )}
          <ButtonLink className="sm:ms-auto" variant="quiet" href="/users/covers?state=ending">
            تغطيات تنتهي اليوم أو غدًا
          </ButtonLink>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
          <fieldset aria-label="متابعة الحسابات" className="flex min-w-0 flex-wrap gap-2">
            <Toggle pressed={!filters.pending} onChange={() => setFilters({ pending: "" })}>
              الكل
            </Toggle>
            {Object.entries(PENDING).map(([value, label]) => (
              <Toggle
                key={value}
                pressed={filters.pending === value}
                onChange={(pressed) => setFilters({ pending: pressed ? value : "" })}
              >
                {label}
              </Toggle>
            ))}
          </fieldset>
          <span role="status" className="text-sm text-muted sm:ms-auto">
            {waiting || query.isPending
              ? "جارٍ البحث…"
              : ready &&
                (query.hasNextPage
                  ? `المعروض حتى الآن · ${formatNumber(users.length)}`
                  : `عدد النتائج · ${formatNumber(users.length)}`)}
          </span>
        </div>
        {users.length > 0 && (
          <Table head={["الاسم", "الدور", "النطاق", "التحقق بخطوتين", "آخر دخول", ""]}>
            {users.map((user) => (
              <tr key={user.id}>
                <td>
                  <span className="flex flex-wrap items-center gap-2 font-semibold">
                    {user.fullName}
                    {/* العادي بلا علامة، فيُرى المتوقف وحده */}
                    {!user.isActive && <Badge tone="bad">متوقف</Badge>}
                  </span>
                  <span dir="ltr" className="text-xs text-muted tabular-nums">
                    {user.phone}
                  </span>
                </td>
                <td className="whitespace-nowrap">{user.roleLabel}</td>
                <td>
                  {user.branchName ?? user.regionName ?? SCOPE_LABELS[user.scope]}
                  {user.stationName && (
                    <span className="block text-xs text-muted">{user.stationName}</span>
                  )}
                </td>
                <td>
                  {user.mfaEnabled ? (
                    <Badge tone="good">مفعّل</Badge>
                  ) : (
                    // من لا يلزمه لا يُكتب عنه شيء
                    user.requiresMfa && <Badge tone="warn">بانتظار الإعداد</Badge>
                  )}
                </td>
                <td className="text-xs whitespace-nowrap text-muted">
                  {user.lastLoginAt ? formatMoment(user.lastLoginAt) : "لم يدخل بعد"}
                </td>
                <td className="text-end">
                  <OpenLink href={`/users/${user.id}`} label={`ملف ${user.fullName}`} />
                </td>
              </tr>
            ))}
          </Table>
        )}
        {!waiting && (
          <>
            <ListState query={query} empty={users.length === 0} emptyText="لا موظف بهذا البحث." />
            <LoadMore query={query} />
          </>
        )}
      </Panel>
      {adding && (
        <UserDialog
          user={null}
          defaultBranchId={filters.branchId}
          onClose={() => setAdding(false)}
          onIssued={(result) => {
            setAdding(false);
            setIssued(result);
          }}
        />
      )}
      {issued && (
        <PasswordDialog
          name={issued.user.fullName}
          phone={issued.user.phone}
          password={issued.temporaryPassword}
          afterwards={issued.user.requiresMfa ? "ثم يفعّل التحقق بخطوتين" : undefined}
          onClose={() => setIssued(undefined)}
        />
      )}
    </Page>
  );
}
