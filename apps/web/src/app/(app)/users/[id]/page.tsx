"use client";

import { can, PERMISSION_LABELS, PERMISSIONS, SCOPE_LABELS, type User } from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Check, Pencil } from "lucide-react";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Page } from "@/components/page";
import { Badge, Button, Lines, ListState, Panel, PanelTitle } from "@/components/ui";
import { UserCovers } from "@/features/covers/user-covers";
import { AccountRecovery } from "@/features/users/account-recovery";
import { UserDialog } from "@/features/users/user-dialog";
import { rolesQuery, usersQuery } from "@/lib/queries";

const BACK = { href: "/users", label: "رجوع إلى الموظفين" };
const placeOf = (user: User) => user.branchName ?? user.regionName ?? SCOPE_LABELS.company;

/** ملف موظف: عمله، ودخوله، وما يستطيع فعله */
export default function UserPage() {
  const { id } = useParams<{ id: string }>();
  const query = useInfiniteQuery(usersQuery({ id }));
  const [editing, setEditing] = useState(false);
  const user = query.data?.pages[0]?.items[0];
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
          <PanelTitle>العمل</PanelTitle>
          <div className="px-5 pb-5">
            <Lines
              items={[
                ["الدور", user.roleLabel],
                ["النطاق", placeOf(user)],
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

/** صلاحيات دوره بأسمائها. تغييرها من شاشة الأدوار، فتسري على كل من يحمله */
function Abilities({ user }: { user: User }) {
  const role = useQuery(rolesQuery).data?.find(({ key }) => key === user.role);
  if (!role) return null;
  return (
    <Panel className="bg-sand!">
      <PanelTitle>ما يستطيع فعله</PanelTitle>
      <ul className="flex flex-wrap gap-2 px-5 pb-5">
        {PERMISSIONS.filter((permission) => can(role, permission)).map((permission) => (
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
