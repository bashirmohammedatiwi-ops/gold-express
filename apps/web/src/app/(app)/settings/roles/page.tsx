"use client";

import {
  can,
  missingDefaultPermissions,
  onlyReads,
  PERMISSION_LABELS,
  PERMISSIONS,
  type Role,
  SCOPE_LABELS,
  SYSTEM_PERMISSION,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Check, Columns2, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { LabelOptions } from "@/components/choices";
import {
  Button,
  FilterSelect,
  Lines,
  ListState,
  Panel,
  PanelTitle,
  Pick,
  Picks,
  textLink,
  WorkColumns,
  WorkPanel,
} from "@/components/ui";
import { RoleAccess } from "@/features/roles/role-access";
import { RoleComparison } from "@/features/roles/role-comparison";
import { RoleDialog } from "@/features/roles/role-dialog";
import { queryString } from "@/lib/api";
import { useFilters } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import { rolesQuery, useMe } from "@/lib/queries";

/** دور مفتوح وما يستطيعه، ومن فعل واحد يُعرف كل من يستطيعه */
export default function RolesPage() {
  const canWrite = can(useMe(), SYSTEM_PERMISSION);
  const query = useQuery(rolesQuery);
  const [filters, setFilters] = useFilters("role", "permission");
  const [comparing, setComparing] = useState(false);
  const [open, setOpen] = useState<Role | "new">();
  const roles = query.data;
  if (!roles) {
    return (
      <Panel>
        <ListState query={query} empty={false} emptyText="" />
      </Panel>
    );
  }
  const permission = PERMISSIONS.find((code) => code === filters.permission);
  const shown = permission ? roles.filter((role) => can(role, permission)) : roles;
  const chosen = shown.find(({ key }) => key === filters.role) ?? shown[0];
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <FilterSelect
          label="من يستطيع"
          value={permission ?? ""}
          onChange={({ target }) => setFilters({ permission: target.value })}
          className="sm:w-80"
        >
          <option value="">كل الأدوار</option>
          <LabelOptions labels={PERMISSION_LABELS} />
        </FilterSelect>
        {canWrite && (
          <div className="flex flex-wrap gap-2">
            {roles.length > 1 && (
              <Button
                variant="secondary"
                aria-expanded={comparing}
                onClick={() => setComparing(!comparing)}
              >
                <Columns2 aria-hidden className="size-4" />
                {comparing ? "إغلاق المقارنة" : "مقارنة دورين"}
              </Button>
            )}
            <Button onClick={() => setOpen("new")}>
              <Plus aria-hidden className="size-4" />
              دور جديد
            </Button>
          </div>
        )}
      </div>
      {canWrite && comparing && roles[0] && (
        <RoleComparison initial={chosen ?? roles[0]} roles={roles} />
      )}
      {canWrite && <RoleReview roles={roles} onReview={setOpen} />}
      {!chosen && (
        <Panel className="p-5">
          <p>لا يوجد دور يحمل هذه الصلاحية.</p>
          <Button variant="quiet" onClick={() => setFilters({ permission: "" })}>
            عرض كل الأدوار
          </Button>
        </Panel>
      )}
      {chosen && (
        <WorkColumns
          current={chosen.label}
          list={
            <Panel>
              <Picks label="الأدوار">
                {shown.map((role) => (
                  <Pick
                    key={role.key}
                    tone="brand"
                    title={role.label}
                    detail={
                      role.permissions.length === 0
                        ? "بلا صلاحيات"
                        : onlyReads(role)
                          ? "للاطلاع فقط"
                          : role.scopes.map((scope) => SCOPE_LABELS[scope]).join("، ")
                    }
                    aside={formatNumber(role.holders)}
                    chosen={role === chosen}
                    onPick={() => setFilters({ role: role.key })}
                  />
                ))}
              </Picks>
            </Panel>
          }
        >
          <RoleWork
            role={chosen}
            reviewRoles={canWrite ? roles : undefined}
            onChange={canWrite && isEditable(chosen) ? () => setOpen(chosen) : undefined}
          />
        </WorkColumns>
      )}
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

function RoleWork({
  role,
  reviewRoles,
  onChange,
}: {
  role: Role;
  reviewRoles: Role[] | undefined;
  onChange: (() => void) | undefined;
}) {
  const { key, label, hint, holders, scopes, requiresMfa } = role;
  return (
    <WorkPanel>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xl">{label}</h2>
          <p className="text-muted">{hint}</p>
        </div>
        {onChange && (
          <Button variant="secondary" onClick={onChange}>
            <Pencil aria-hidden className="size-4" />
            تعديل
          </Button>
        )}
      </div>
      <Lines
        items={[
          [
            "يحمله",
            <Link key={key} href={`/users${queryString({ role: key })}`} className={textLink}>
              {formatNumber(holders)}
            </Link>,
          ],
          ["يعمل في", scopes.map((scope) => SCOPE_LABELS[scope]).join("، ")],
          ["التحقق بخطوتين", requiresMfa ? "إلزامي" : "اختياري"],
        ]}
      />
      {reviewRoles && <RoleAccess role={role} roles={reviewRoles} />}
      {!role.permissions.length && <p>لا توجد صلاحيات لهذا الدور.</p>}
      <ul aria-label="ماذا يستطيع" className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {PERMISSIONS.filter((permission) => can(role, permission)).map((permission) => (
          <li key={permission} className="flex items-start gap-2">
            <Check aria-hidden className="mt-1 size-4.5 shrink-0 text-good" />
            {PERMISSION_LABELS[permission]}
          </li>
        ))}
      </ul>
    </WorkPanel>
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
