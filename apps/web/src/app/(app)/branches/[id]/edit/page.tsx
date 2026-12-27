"use client";

import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { Page } from "@/components/page";
import { ListState, Panel } from "@/components/ui";
import { BranchForm } from "@/features/branches/branch-form";
import { branchesQuery } from "@/lib/queries";

export default function EditBranchPage() {
  const id = Number(useParams<{ id: string }>().id);
  const query = useQuery(branchesQuery);
  const branch = query.data?.find((each) => each.id === id);
  if (branch) return <BranchForm branch={branch} />;
  return (
    <Page title="تعديل الفرع" back={{ href: "/branches", label: "رجوع إلى الفروع" }}>
      <Panel>
        <ListState query={query} empty={query.data !== undefined} emptyText="لا يوجد هذا الفرع." />
      </Panel>
    </Page>
  );
}
