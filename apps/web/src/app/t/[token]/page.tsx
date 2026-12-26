import type { Metadata } from "next";
import { TrackPage } from "@/features/tracking/track-page";

export const metadata: Metadata = {
  title: "طلبك",
  // الرابط نفسه هو المفتاح، فلا يخرج إلى موقع آخر
  referrer: "no-referrer",
  // المتصفح يحوّل أي رقم إلى هاتف، ومبلغه ورقم شحنته ليسا هاتفاً
  formatDetection: { telephone: false },
};

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <TrackPage token={token} />;
}
