import { OneHandover } from "@/features/portal/handover/one-handover";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <OneHandover id={Number((await params).id)} />;
}
