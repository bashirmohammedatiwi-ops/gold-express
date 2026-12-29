"use client";

import type { User } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button, LoadMore, Panel, PanelTitle } from "@/components/ui";
import { CoverDialog } from "./cover-dialog";
import { CoverTable } from "./cover-list";
import { coversQuery, useGivesCovers } from "./cover-queries";

/** تغطياته في صفحته. لا تظهر البطاقة فارغة لمن لا يستطيع أن يعطيه */
export function UserCovers({ user }: { user: User }) {
  const query = useInfiniteQuery(coversQuery({ userId: user.id }));
  const [isGiving, setGiving] = useState(false);
  const covers = query.data?.pages.flatMap(({ items }) => items) ?? [];
  const canGive = useGivesCovers() && user.manageable && user.isActive;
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
          يعمل في فرعه وحده. إذا غاب زميل في فرع آخر فأعطِه دوره هناك أياماً محددة.
        </p>
      )}
      <LoadMore query={query} />
      {isGiving && <CoverDialog user={user} onClose={() => setGiving(false)} />}
    </Panel>
  );
}
