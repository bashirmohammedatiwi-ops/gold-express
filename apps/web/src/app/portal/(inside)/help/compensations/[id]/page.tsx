import { OneCompensation } from "@/features/portal/help/one-compensation";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <OneCompensation id={Number((await params).id)} />;
}
