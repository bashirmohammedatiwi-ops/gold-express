import { OnePayout } from "@/features/portal/money/one-payout";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <OnePayout id={Number((await params).id)} />;
}
