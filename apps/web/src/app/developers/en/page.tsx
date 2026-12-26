import type { Metadata } from "next";
import { GuidePage } from "@/features/developers/guide-page";

export const metadata: Metadata = { title: { absolute: "Developer guide · Dahab Express" } };

export default function Page() {
  return <GuidePage language="en" />;
}
