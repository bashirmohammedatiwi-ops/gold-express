"use client";

import {
  can,
  PERMISSION_LABELS,
  PERMISSIONS,
  SCOPE_LABELS,
  SENSITIVE_PERMISSIONS,
  type User,
} from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Check, Pencil } from "lucide-react";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Page } from "@/components/page";
import {
  Badge,
  Button,
  Lines,
  ListState,
  Panel,
  PanelTitle,
  SearchInput,
  Toggle,
} from "@/components/ui";
import { UserCovers } from "@/features/covers/user-covers";
import { permissionMatches } from "@/features/roles/permission-search";
import { RoleAccess } from "@/features/roles/role-access";
import { AccountRecovery } from "@/features/users/account-recovery";
import { UserDialog } from "@/features/users/user-dialog";
import { formatNumber } from "@/lib/format";
import { rolesQuery, useMe, usersQuery } from "@/lib/queries";

const BACK = { href: "/users", label: "رجوع إلى الموظفين" };
const placeOf = (user: User) => user.branchName ?? user.regionName ?? SCOPE_LABELS[user.scope];

/** ملف موظف: عمله، ودخوله، وما يستطيع فعله */
export default function UserPage() {
  const { id } = useParams<{ id: string }>();
  const query = useInfiniteQuery(usersQuery({ id }));
  const [editing, setEditing] = useState(false);
  const account = query.data?.pages[0]?.items[0];
  const mayWrite = can(useMe(), "users.write");
  const user = account && { ...account, manageable: mayWrite && account.manageable };
  if (!user) {
    return (
      <Page title="ملف موظف" back={BACK}>
        <Panel>
          <ListState query={query} empty emptyText="لا يوجد هذا الموظف." />
        </Panel>
      </Page>
    );
  }
  return (
    <Page
      title={user.fullName}
      description={`${user.roleLabel}، ${placeOf(user)}`}
      back={BACK}
      download={{ name: "users", filters: { id } }}
      actions={
        user.manageable && (
          <Button variant="secondary" onClick={() => setEditing(true)}>
            <Pencil aria-hidden className="size-4" />
            تعديل
          </Button>
        )
      }
    >
      <div className="grid items-start gap-4.5 lg:grid-cols-2">
        <Panel>
          <PanelTitle>الحساب</PanelTitle>
          <div className="px-5 pb-5">
            <Lines
              items={[
                ...(user.stationName ? ([["المحطة", user.stationName]] as const) : []),
                [
                  "رقم الموبايل",
                  <bdi key="phone" dir="ltr">
                    {user.phone}
                  </bdi>,
                ],
                [
                  "الحالة",
                  <Badge key="state" tone={user.isActive ? "good" : "bad"}>
                    {user.isActive ? "فعال" : "متوقف"}
                  </Badge>,
                ],
              ]}
            />
          </div>
        </Panel>
        <AccountRecovery user={user} />
      </div>
      <UserCovers user={user} />
      <Abilities user={user} />
      {editing && <UserDialog user={user} defaultBranchId="" onClose={() => setEditing(false)} />}
    </Page>
  );
}

/** ما يُقرأ بنظرة لا يحتاج بحثاً */
const FEW = 8;

/** صلاحيات دوره بأسمائها. تغييرها من شاشة الأدوار، فتسري على كل من يحمله */
function Abilities({ user }: { user: User }) {
  const roles = useQuery(rolesQuery).data;
  const role = roles?.find(({ key }) => key === user.role);
  const [filter, setFilter] = useState("");
  const [sensitive, setSensitive] = useState(false);
  if (!role || !roles) return null;
  const granted = PERMISSIONS.filter((p) => can(role, p));
  const shown = granted
    .filter(permissionMatches(filter))
    .filter((p) => !sensitive || SENSITIVE_PERMISSIONS.includes(p));
  return (
    <Panel className="bg-sand!">
      <PanelTitle>صلاحيات الدور الأساسي</PanelTitle>
      <div className="grid min-w-0 gap-3 px-5 pb-4">
        <p>
          {user.isActive
            ? "بحسب دوره الأصلي دون التغطيات المؤقتة"
            : "الحساب متوقف. تظهر هنا صلاحيات دوره عند التفعيل."}{" "}
          · {placeOf(user)}
        </p>
        <RoleAccess role={role} roles={roles} />
        {granted.length > FEW && (
          <div className="flex flex-wrap gap-2 items-center">
            <SearchInput label="ابحث في صلاحيات الموظف" value={filter} onChange={setFilter} />
            <Toggle pressed={sensitive} onChange={setSensitive}>
              الحساسة فقط
            </Toggle>
            <span role="status" className="text-sm text-muted">
              {shown.length
                ? `المعروض ${formatNumber(shown.length)} من ${formatNumber(granted.length)}`
                : "لا توجد صلاحيات مطابقة"}
            </span>
          </div>
        )}
      </div>
      <ul className="flex flex-wrap gap-2 px-5 pb-5">
        {shown.map((permission) => (
          <li
            key={permission}
            className="flex items-center gap-1.5 rounded-control bg-good-wash px-3 py-1.5 font-semibold text-good"
          >
            <Check aria-hidden className="size-4 shrink-0" />
            {PERMISSION_LABELS[permission]}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
