import { IntakePage } from "@/features/portal/link/intake-page";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <IntakePage id={Number((await params).id)} />;
}
