"use client";

import { can, type User } from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button, LoadMore, Panel, PanelTitle } from "@/components/ui";
import { rolesQuery } from "@/lib/queries";
import { CoverDialog } from "./cover-dialog";
import { CoverTable } from "./cover-list";
import { coversQuery, useGivesCovers } from "./cover-queries";

/** تغطياته في صفحته. لا تظهر البطاقة فارغة لمن لا يستطيع أن يعطيه */
export function UserCovers({ user }: { user: User }) {
  const query = useInfiniteQuery(coversQuery({ userId: user.id }));
  const [isGiving, setGiving] = useState(false);
  const covers = query.data?.pages.flatMap(({ items }) => items) ?? [];
  const mayGive = useGivesCovers() && user.manageable && user.isActive;
  const role = useQuery({ ...rolesQuery, enabled: mayGive }).data?.find((r) => r.key === user.role);
  const canGive = mayGive && role?.grantable && !can(role, "shipments.carry");
  if (covers.length === 0 && !canGive) return null;
  return (
    <Panel>
      <PanelTitle
        aside={
          canGive && (
            <Button variant="secondary" onClick={() => setGiving(true)}>
              أعطِه تغطية
            </Button>
          )
        }
      >
        التغطية المؤقتة
      </PanelTitle>
      {covers.length > 0 ? (
        <CoverTable covers={covers} isOwn />
      ) : (
        <p className="px-5 pb-5 text-muted">
          لا توجد تغطيات مسجّلة لهذا الموظف. يمكنك منحه دوراً مؤقتاً في فرع لفترة محددة.
        </p>
      )}
      <LoadMore query={query} />
      {canGive && isGiving && <CoverDialog user={user} onClose={() => setGiving(false)} />}
    </Panel>
  );
}
