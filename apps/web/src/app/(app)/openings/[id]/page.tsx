"use client";

import { useParams } from "next/navigation";
import { OpeningNight } from "@/features/openings/opening-night";

/** ليلة نقل واحدة كما تراها الإدارة */
export default function OpeningPage() {
  const id = Number(useParams<{ id: string }>().id);
  return <OpeningNight id={id} back={{ href: "/settings/openings", label: "رجوع إلى الفروع" }} />;
}
