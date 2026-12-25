"use client";

import { useQuery } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useFilters } from "@/lib/filters";
import { numberOrNull } from "@/lib/form";
import { branchesQuery, useMe } from "@/lib/queries";
import { BranchField } from "./choices";
import { Page } from "./page";
import { Panel } from "./ui";

export interface WorkBranch {
  id: number;
  name: string;
  /** لمن يختار الفرع: رجوع إلى الاختيار */
  back?: { href: string; label: string };
}

/** شاشات تعمل على فرع واحد. موظف الفرع يدخلها مباشرة، ومن يرى أكثر من فرع يختار أولاً */
export function WithBranch({
  title,
  header,
  children,
}: {
  title: string;
  header?: ReactNode;
  children: (branch: WorkBranch) => ReactNode;
}) {
  const me = useMe();
  const pathname = usePathname();
  const [{ branchId }, setFilters] = useFilters("branchId");
  const branches = useQuery(branchesQuery).data ?? [];
  if (me.branchId !== null) return children({ id: me.branchId, name: me.branchName ?? "" });
  const chosen = numberOrNull(branchId);
  if (chosen !== null) {
    return children({
      id: chosen,
      name: branches.find(({ id }) => id === chosen)?.name ?? "",
      back: { href: pathname, label: "اختيار فرع آخر" },
    });
  }
  return (
    <Page title={title} description="اختر الفرع أولاً" header={header}>
      <Panel className="max-w-xl p-5">
        <BranchField value="" onChange={(event) => setFilters({ branchId: event.target.value })} />
      </Panel>
    </Page>
  );
}
