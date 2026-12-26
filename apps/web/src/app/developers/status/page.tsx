import type { Metadata } from "next";
import { StatusPage } from "@/features/developers/status-page";

export const metadata: Metadata = { title: { absolute: "حال خدمة الربط · ذهب اكسبرس" } };

export default function Page() {
  return <StatusPage language="ar" />;
}
