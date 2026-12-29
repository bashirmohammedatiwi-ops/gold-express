import { OneKeyPage } from "@/features/portal/link/one-key";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <OneKeyPage id={Number((await params).id)} />;
}
