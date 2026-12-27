"use client";

import { can, SCOPE_LABELS, type User, type UserWithPassword } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import { PasswordDialog } from "@/components/password-dialog";
import { SectionTabs } from "@/components/section-tabs";
import {
  Badge,
  Button,
  FilterSelect,
  ListState,
  LoadMore,
  Panel,
  SearchInput,
  Table,
  Toggle,
} from "@/components/ui";
import { UserDialog } from "@/features/users/user-dialog";
import { useFilters, useSearchText } from "@/lib/filters";
import { formatDateTime } from "@/lib/format";
import { TEAM_TABS } from "@/lib/nav-tabs";
import { rolesQuery, useMe, usersQuery } from "@/lib/queries";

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
  const users = query.data?.pages.flatMap((page) => page.items) ?? [];
  const [open, setOpen] = useState<"new" | User>();
  const [issued, setIssued] = useState<UserWithPassword>();

  return (
    <Page
      title="الفريق"
      description="الدور يحدد ما يفعله الشخص، والنطاق يحدد ما يراه."
      header={<SectionTabs label="الفريق" tabs={TEAM_TABS} />}
      download={{ name: "users", filters: { ...filters, q: search.settled } }}
      actions={
        canWrite && (
          <Button onClick={() => setOpen("new")}>
            <Plus aria-hidden className="size-4" />
            مستخدم جديد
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
          <FilterSelect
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
          </FilterSelect>
          <BranchFilter
            value={filters.branchId}
            onChange={(branchId) => setFilters({ branchId })}
          />
          <FilterSelect
            label="الحالة"
            value={filters.status}
            onChange={(event) => setFilters({ status: event.target.value })}
            className="sm:w-36!"
          >
            <option value="">كل الحالات</option>
            <option value="active">فعال</option>
            <option value="inactive">متوقف</option>
          </FilterSelect>
          {Object.entries(PENDING).map(([key, label]) => (
            <Toggle
              key={key}
              pressed={filters.pending === key}
              onChange={(pressed) => setFilters({ pending: pressed ? key : "" })}
            >
              {label}
            </Toggle>
          ))}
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
                  ) : user.requiresMfa ? (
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
                      className="px-2.5!"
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
          onClose={() => setOpen(undefined)}
          onIssued={(result) => {
            setOpen(undefined);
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
