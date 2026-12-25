"use client";

import type { ExportFile } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Notice, type Tone, textLink } from "@/components/ui";
import { myFilesQuery } from "@/lib/file-queries";
import { formatNumber } from "@/lib/format";
import { APPROVERS, FileAction } from "./file-action";

/** ملف لم يخرج في لحظته: يُجهَّز، أو تجاوز حد اليوم. يتابعه المستخدم هنا أو يغلق ويكمل عمله */
export function QueuedFile({ id }: { id: number }) {
  const query = useInfiniteQuery(myFilesQuery);
  const file = query.data?.pages.flatMap(({ items }) => items).find((item) => item.id === id);
  if (!file) return <p className="py-6 text-center text-muted">نجهّز الملف…</p>;
  const { tone, title, detail } = tell(file);
  return (
    <div className="grid gap-4">
      <Notice tone={tone}>
        <p className="font-bold">{title}</p>
        <p>{detail}</p>
      </Notice>
      <FileAction file={file} main />
      <Link href="/files" className={textLink}>
        ملفاتي
      </Link>
    </div>
  );
}

function tell(file: ExportFile): { tone: Tone; title: string; detail: string } {
  const rows = file.rows === null ? "" : `${formatNumber(file.rows)} سطر. `;
  switch (file.state) {
    case "ready":
      return { tone: "good", title: "الملف جاهز", detail: `${file.title}، ${rows}` };
    case "over_limit":
      return {
        tone: "warn",
        title: file.hasPhones ? "وصلت حد الهواتف الكاملة اليوم" : "وصلت حد اليوم",
        detail: `${rows}يوافق عليه ${APPROVERS[file.approver]}، لهذا الملف بفلاتره وحده.`,
      };
    case "asked":
      return {
        tone: "good",
        title: `وصل الطلب إلى ${APPROVERS[file.approver]}`,
        detail: "عند الموافقة يُجهَّز الملف وتجده في «ملفاتي».",
      };
    case "failed":
      return { tone: "bad", title: "لم يُجهَّز الملف", detail: file.answer ?? "اطلبه مرة ثانية" };
    default:
      return {
        tone: "neutral",
        title: "نجهّز الملف",
        detail: "طويل ويحتاج وقتاً. أغلق النافذة وأكمل عملك، وتجده في «ملفاتي».",
      };
  }
}
