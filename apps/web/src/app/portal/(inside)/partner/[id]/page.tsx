import { MerchantPage } from "@/features/portal/partner/merchant-page";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <MerchantPage id={Number((await params).id)} />;
}
