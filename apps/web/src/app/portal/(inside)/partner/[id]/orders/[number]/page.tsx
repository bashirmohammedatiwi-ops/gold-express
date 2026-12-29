import { MerchantOrderPage } from "@/features/portal/partner/merchant-order";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string; number: string }>;
}) {
  const { id, number } = await params;
  return <MerchantOrderPage id={Number(id)} number={number} />;
}
