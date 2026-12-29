import { OrderPage } from "@/features/portal/orders/order-page";

export default async function Page({ params }: { params: Promise<{ number: string }> }) {
  return <OrderPage number={(await params).number} />;
}
