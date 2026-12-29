"use client";

import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { Page } from "@/components/page";
import { ListState, Panel } from "@/components/ui";
import { ColumnsButton, UploadFile } from "@/features/uploads/upload-file";
import { uploadQuery } from "@/lib/upload-queries";

export default function ShipmentFilePage() {
  const id = Number(useParams<{ id: string }>().id);
  const query = useQuery(uploadQuery(id));
  const upload = query.data;
  return (
    <Page
      title={upload?.name ?? "ملف شحنات"}
      description={upload && [upload.merchantName, upload.storeName].filter(Boolean).join("، ")}
      back={{ href: "/shipments/files", label: "رجوع إلى الملفات" }}
      actions={upload && <ColumnsButton upload={upload} />}
      {...(upload && { download: { name: "shipment-upload", filters: { id } } })}
    >
      {upload ? (
        <UploadFile upload={upload} />
      ) : (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
    </Page>
  );
}
