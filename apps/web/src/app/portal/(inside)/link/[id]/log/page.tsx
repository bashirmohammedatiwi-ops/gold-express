import { KeyLogPage } from "@/features/portal/link/key-log";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <KeyLogPage id={Number((await params).id)} />;
}
