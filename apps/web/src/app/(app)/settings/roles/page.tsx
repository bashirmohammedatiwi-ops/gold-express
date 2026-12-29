"use client";

import {
  can,
  missingDefaultPermissions,
  PERMISSION_LABELS,
  PERMISSIONS,
  type Role,
  SYSTEM_PERMISSION,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Check, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { Badge, Button, ListState, Panel, PanelTitle, Table } from "@/components/ui";
import { RoleDialog } from "@/features/roles/role-dialog";
import { formatNumber } from "@/lib/format";
import { rolesQuery, useMe } from "@/lib/queries";

export default function RolesPage() {
  const canWrite = can(useMe(), SYSTEM_PERMISSION);
  const query = useQuery(rolesQuery);
  const [open, setOpen] = useState<Role | "new">();
  const roles = query.data;
  if (!roles) {
    return (
      <Panel>
        <ListState query={query} empty={false} emptyText="" />
      </Panel>
    );
  }
  return (
    <>
      <Panel>
        <PanelTitle
          aside={
            canWrite && (
              <Button onClick={() => setOpen("new")}>
                <Plus aria-hidden className="size-4" />
                دور جديد
              </Button>
            )
          }
        >
          الأدوار
        </PanelTitle>
        <ul className="grid gap-x-8 gap-y-5 p-5 sm:grid-cols-2">
          {roles.map((role) => (
            <li key={role.key} className="flex items-start justify-between gap-3">
              <div>
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {role.label}
                  <Badge>يحمله {formatNumber(role.holders)}</Badge>
                </p>
                <p className="text-muted">{role.hint}</p>
              </div>
              {canWrite && isEditable(role) && (
                <Button
                  variant="quiet"
                  aria-label={`تعديل ${role.label}`}
                  onClick={() => setOpen(role)}
                >
                  <Pencil aria-hidden className="size-4" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      </Panel>
      {canWrite && <RoleReview roles={roles} onReview={setOpen} />}
      <Panel>
        <PanelTitle
          aside={<span className="text-xs text-muted">والنطاق يحدد أي فروع يشملها ذلك</span>}
        >
          الصلاحيات
        </PanelTitle>
        <Table head={["الصلاحية", ...roles.map((role) => role.label)]}>
          {PERMISSIONS.map((permission) => (
            <tr key={permission}>
              <th scope="row" className="px-4 text-start font-semibold whitespace-nowrap">
                {PERMISSION_LABELS[permission]}
              </th>
              {roles.map((role) => (
                <td key={role.key}>
                  {can(role, permission) ? (
                    <Check aria-label="نعم" className="size-5 text-good" />
                  ) : (
                    <span className="sr-only">لا</span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </Table>
      </Panel>
      {open && (
        <RoleDialog
          role={open === "new" ? null : open}
          roles={roles}
          onClose={() => setOpen(undefined)}
        />
      )}
    </>
  );
}

/** دور الإدارة العامة ثابت */
const isEditable = (role: Role) => !can(role, SYSTEM_PERMISSION);

function RoleReview({ roles, onReview }: { roles: Role[]; onReview: (role: Role) => void }) {
  const review = roles
    .filter(isEditable)
    .map((role) => ({ role, missing: missingDefaultPermissions(role) }))
    .filter(({ missing }) => missing.length);
  if (!review.length) return null;
  return (
    <Panel>
      <PanelTitle>صلاحيات للمراجعة</PanelTitle>
      <div className="space-y-3 p-5">
        <p className="text-muted">
          هذه الصلاحيات موجودة في التعريف الافتراضي وقد تكون الإدارة سحبتها عمدًا. لا تتغير الصلاحيات
          بمجرد فتح المراجعة.
        </p>
        <ul className="space-y-3">
          {review.map(({ role, missing }) => (
            <li key={role.key} className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{role.label}</p>
                <p>{missing.map((permission) => PERMISSION_LABELS[permission]).join("، ")}</p>
              </div>
              <Button
                variant="quiet"
                aria-label={`مراجعة ${role.label}`}
                onClick={() => onReview(role)}
              >
                مراجعة
              </Button>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}
