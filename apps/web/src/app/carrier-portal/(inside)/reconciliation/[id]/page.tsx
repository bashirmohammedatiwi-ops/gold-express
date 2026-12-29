import { OwnReconciliationPage } from "@/features/carrier-portal/reconciliation-pages";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <OwnReconciliationPage id={Number((await params).id)} />;
}
