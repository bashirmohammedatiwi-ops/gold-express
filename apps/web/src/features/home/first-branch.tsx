"use client";

import { can, type Overview } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Building2 } from "lucide-react";
import { ButtonLink, Callout } from "@/components/ui";
import { branchesQuery, useMe } from "@/lib/queries";

/** أول دخول إلى نظام فارغ: أول خطوة واحدة، وبعدها تقول صفحة الفرع ما بقي */
export function FirstBranch({ regions }: Pick<Overview, "regions">) {
  const me = useMe();
  const mayBeEmpty =
    can(me, "branches.write") && regions.every(({ branchCount }) => branchCount === 0);
  const branches = useQuery({ ...branchesQuery, enabled: mayBeEmpty }).data;
  if (!mayBeEmpty || branches?.length !== 0) return null;
  return (
    <Callout
      icon={Building2}
      tone="brand"
      title="ابدأ بأول فرع"
      detail="اسمه ومديره ومناطقه في صفحة واحدة. بعدها تقول لك صفحة الفرع ما بقي: سعر المناطق، والمحاسب، والمندوب."
      actions={
        <ButtonLink variant="gold" href="/branches/new">
          افتح أول فرع
        </ButtonLink>
      }
    />
  );
}
