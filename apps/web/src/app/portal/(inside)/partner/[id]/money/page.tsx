import { MerchantMoneyPage } from "@/features/portal/partner/merchant-money";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <MerchantMoneyPage id={Number((await params).id)} />;
}
