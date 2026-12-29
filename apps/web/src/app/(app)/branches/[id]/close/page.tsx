import { notFound } from "next/navigation";
import { BranchClose } from "@/features/branches/branch-close";

export default async function CloseBranchPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  return <BranchClose branchId={id} />;
}
