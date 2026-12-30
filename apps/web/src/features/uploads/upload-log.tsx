"use client";

import { can, type UploadLogRow } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ListState, LoadMore, Panel, PanelTitle, Table, textLink } from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { uploadLogQuery, useUploadScope } from "@/lib/upload-queries";

/** من رفع ماذا وكم أُنشئ منه. ملف التاجر من تطبيقه بأعداده وحدها */
export function UploadLog({ branchId, merchantId }: { branchId: string; merchantId: string }) {
  const scope = useUploadScope();
  const read = can(useMe(), "merchants.read");
  const options = uploadLogQuery({ branchId, merchantId });
  const query = useInfiniteQuery({ ...options, queryKey: [...options.queryKey, scope] });
  const files = query.data?.pages.flatMap(({ items }) => items) ?? [];
  return (
    <Panel>
      <PanelTitle>الملفات السابقة</PanelTitle>
      {files.length > 0 && (
        <Table head={["الملف", "رُفع", "التاجر", "رفعه", "أسطره", "أُنشئت", "الباقي"]}>
          {files.map((file) => (
            <FileRow key={file.id} file={file} read={read} />
          ))}
        </Table>
      )}
      <ListState
        query={query}
        empty={files.length === 0}
        emptyText={
          read ? "لم يُرفع ملف بعد. اختر التاجر فوق ثم ملفه." : "لا توجد ملفات ضمن نطاق عملك."
        }
      />
      <LoadMore query={query} />
    </Panel>
  );
}

function FileRow({ file, read }: { file: UploadLogRow; read: boolean }) {
  const left = file.ready + file.doubtful + file.refused;
  return (
    <tr>
      <td className="wrap-anywhere">
        {file.mayOpen ? (
          <Link href={`/shipments/files/${file.id}`} className={textLink}>
            {file.name}
          </Link>
        ) : (
          <span className="font-semibold">{file.name}</span>
        )}
      </td>
      <td className="whitespace-nowrap text-muted">{formatMoment(file.createdAt)}</td>
      <td>
        {read ? (
          <Link href={`/merchants/${file.merchantId}`} className={textLink}>
            {file.merchantName}
          </Link>
        ) : (
          file.merchantName
        )}
        {file.storeName && <span className="block text-xs text-muted">{file.storeName}</span>}
      </td>
      <td>
        {file.byName}
        <span className="block text-xs text-muted">
          {file.isByMerchant ? "من تطبيق التاجر" : file.branchName}
        </span>
      </td>
      <td className="tabular-nums">{formatNumber(file.rows)}</td>
      <td className="font-semibold text-good tabular-nums">{formatNumber(file.created)}</td>
      <td className="tabular-nums">{left > 0 ? formatNumber(left) : "لا شيء"}</td>
    </tr>
  );
}
