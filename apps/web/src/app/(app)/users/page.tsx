"use client";

import { can, SCOPE_LABELS, type UserWithPassword } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { BranchField, LabelOptions } from "@/components/choices";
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
} from "@/components/ui";
import { UserDialog } from "@/features/users/user-dialog";
import { useFilters, useSearchText } from "@/lib/filters";
import { formatMoment } from "@/lib/format";
import { branchesQuery, rolesQuery, useMe, usersQuery } from "@/lib/queries";

const STATES = { active: "فعال", inactive: "متوقف" };
const PENDING = { mfa: "بلا تحقق بخطوتين", first_login: "لم يدخلوا بعد" };

export default function UsersPage() {
  const me = useMe();
  const canWrite = can(me, "users.write");
  const search = useSearchText();
  const [filters, setFilters] = useFilters("role", "branchId", "status", "pending");
  const query = useInfiniteQuery({
    ...usersQuery({ ...filters, q: search.settled }),
    placeholderData: keepPreviousData,
  });
  const roles = useQuery(rolesQuery).data ?? [];
  const branches = useQuery(branchesQuery).data ?? [];
  const users = query.data?.pages.flatMap((page) => page.items) ?? [];
  const [adding, setAdding] = useState(false);
  const [issued, setIssued] = useState<UserWithPassword>();

  return (
    <Page
      title="الموظفون"
      download={{ name: "users", filters: { ...filters, q: search.settled } }}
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
            empty="بالدور أو الفرع"
            chosen={[
              roles.find(({ key }) => key === filters.role)?.label,
              branches.find(({ id }) => String(id) === filters.branchId)?.name,
              STATES[filters.status as keyof typeof STATES],
              PENDING[filters.pending as keyof typeof PENDING],
            ]}
          >
            <SelectField
              label="الدور"
              value={filters.role}
              onChange={(event) => setFilters({ role: event.target.value })}
            >
              <option value="">كل الأدوار</option>
              {roles.map((role) => (
                <option key={role.key} value={role.key}>
                  {role.label}
                </option>
              ))}
            </SelectField>
            {branches.length > 1 && (
              <BranchField
                every="كل الفروع"
                value={filters.branchId}
                onChange={(event) => setFilters({ branchId: event.target.value })}
              />
            )}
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
          <ButtonLink variant="quiet" href="/users/covers?state=ending">
            تغطيات تنتهي اليوم أو غدًا
          </ButtonLink>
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
                  {user.branchName ?? user.regionName ?? SCOPE_LABELS.company}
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
        <ListState query={query} empty={users.length === 0} emptyText="لا موظف بهذا البحث." />
        <LoadMore query={query} />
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
