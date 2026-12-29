"use client";

import { PlainDownload } from "@/features/downloads/plain-download";
import { queryString } from "@/lib/api";
import { ownFile } from "../api";
import { useCan } from "../queries";

export interface OwnDownloadProps {
  /** اسم الملف في السيرفر، بعد ‎/api/exports/‎ */
  name: string;
  /** فلاتر الشاشة نفسها، فيخرج في الملف ما يراه */
  filters?: Record<string, string | number | null | undefined>;
}

/** تنزيل ما في الشاشة. لمن فتح له صاحب الحساب التنزيل */
export function OwnDownload({ name, filters = {} }: OwnDownloadProps) {
  if (!useCan("exports.download")) return null;
  return (
    <PlainDownload
      description="كما في الشاشة وفلاترها، لكل الصفحات. يُكتب في الملف اسمك ووقته."
      save={(format) => ownFile(`/exports/${name}${queryString({ ...filters, format })}`)}
    />
  );
}
