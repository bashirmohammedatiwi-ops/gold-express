"use client";

import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { Fragment, type ReactNode } from "react";
import { useFilters } from "@/lib/filters";

import { branchesQuery, useMe } from "@/lib/queries";
import { ChooseOption, NamedOptions } from "./choices";
import { Page } from "./page";
import { ButtonLink, ListState, Panel, SelectField } from "./ui";

export interface WorkBranch {
  id: number;
  name: string;
  /** لمن يختار الفرع: رجوع إلى الاختيار */
  back?: { href: string; label: string };
}

/** شاشات تعمل على فرع واحد. موظف الفرع يدخلها مباشرة، ومن يرى أكثر من فرع يختار أولاً */
export function WithBranch({
  title,
  children,
}: {
  title: string;
  children: (branch: WorkBranch) => ReactNode;
}) {
  const me = useMe();
  const pathname = usePathname();
  const [{ branchId }, setFilters] = useFilters("branchId");
  const readingScans = pathname === "/scans/live" || pathname === "/scans/refusals";
  const directory = can(me, "branches.read");
  const multi = me.scope !== "branch" && me.branchId === null;
  const query = useQuery({
    ...branchesQuery,
    queryKey: [
      ...branchesQuery.queryKey,
      "workspace",
      JSON.stringify([me.id, me.scope, me.regionId]),
    ],
    enabled: multi && directory,
    refetchOnMount: "always",
    retry: false,
  });
  const explain = (text: string, reset = false) => (
    <Page title={title} description={text}>
      {reset && (
        <ButtonLink href={pathname} prefetch={false}>
          فتح فرعي
        </ButtonLink>
      )}
    </Page>
  );
  if (readingScans && !directory && !can(me, "shipments.store") && !can(me, "couriers.witness")) {
    return explain("لا تملك صلاحية متابعة المسح");
  }
  const render = (branch: WorkBranch) => (
    <Fragment key={JSON.stringify([me.id, me.scope, me.regionId, branch.id])}>
      {children(branch)}
    </Fragment>
  );
  if (me.scope === "branch" && me.branchId !== null) {
    if (branchId && branchId !== String(me.branchId)) return explain("الرابط يخص فرعاً آخر", true);
    return render({ id: me.branchId, name: me.branchName ?? "" });
  }
  if (!multi || (me.scope === "region" && me.regionId === null))
    return explain("لم يُحدّد نطاق عملك");
  if (!directory) return explain("تحتاج إلى صلاحية قراءة الفروع لاختيار فرع العمل");
  // نتحقق من الدليل عند دخول الشاشة حتى لو بقيت قائمة قديمة في الذاكرة.
  const branches =
    query.isSuccess && query.isFetchedAfterMount
      ? query.data.filter((b) => me.scope === "company" || b.regionId === me.regionId)
      : [];
  const chosen = branches.find((b) => String(b.id) === branchId);
  if (chosen)
    return render({
      id: chosen.id,
      name: chosen.name,
      back: { href: pathname, label: "اختيار فرع آخر" },
    });
  return (
    <Page title={title} description="اختر الفرع أولاً">
      <Panel className="max-w-xl space-y-3 p-5">
        {branches.length ? (
          <>
            {branchId && <p role="alert">الفرع في الرابط غير متاح لك. اختر فرعاً من القائمة.</p>}
            <SelectField
              label="الفرع"
              name="branchId"
              required
              value=""
              onChange={(event) => setFilters({ branchId: event.target.value })}
            >
              <ChooseOption />
              <NamedOptions items={branches} />
            </SelectField>
          </>
        ) : (
          <ListState
            query={{
              error: query.error,
              refetch: query.refetch,
              isPending: query.isPending || !query.isFetchedAfterMount,
            }}
            empty
            emptyText="لا توجد فروع في نطاق عملك"
          />
        )}
      </Panel>
    </Page>
  );
}
