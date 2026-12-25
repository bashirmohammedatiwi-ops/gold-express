import { notFound } from "next/navigation";
import { BranchBoard } from "@/features/branches/branch-board";

export default async function BranchPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  return <BranchBoard branchId={id} />;
}
