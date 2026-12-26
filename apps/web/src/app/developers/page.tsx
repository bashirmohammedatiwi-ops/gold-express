import type { Metadata } from "next";
import { GuidePage } from "@/features/developers/guide-page";

export const metadata: Metadata = { title: "دليل المبرمج" };

export default function Page() {
  return <GuidePage language="ar" />;
}
