"use client";

import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Page } from "@/components/page";
import { ListState, Notice, Panel } from "@/components/ui";
import { ColumnsButton, UploadFile } from "@/features/uploads/upload-file";
import { UploadEditing } from "@/features/uploads/use-upload-edit";
import { uploadQuery, useUploadScope } from "@/lib/upload-queries";

export default function ShipmentFilePage() {
  const id = Number(useParams<{ id: string }>().id);
  const scope = useUploadScope();
  return <FileDetail key={JSON.stringify([scope, id])} id={id} scope={scope} />;
}

function FileDetail({ id, scope }: { id: number; scope: string }) {
  const [blocked, setBlocked] = useState(false);
  const [editing, setEditing] = useState(false);
  const options = uploadQuery(id);
  const query = useQuery({
    ...options,
    enabled: !blocked && !editing,
    retry: false,
    queryKey: [...options.queryKey, scope],
  });
  if (blocked)
    return (
      <Page title="ملف شحنات" back={{ href: "/shipments/files", label: "رجوع إلى الملفات" }}>
        <Notice tone="warn">
          تغيّرت جلسة العمل أو صلاحياتك. افتح الملف مجدداً بعد مراجعة الحساب.
        </Notice>
      </Page>
    );
  const upload = query.isSuccess ? query.data : undefined;
  return (
    <UploadEditing.Provider value={{ editing, setEditing, setBlocked }}>
      <Page
        title={upload?.name ?? "ملف شحنات"}
        description={upload && [upload.merchantName, upload.storeName].filter(Boolean).join("، ")}
        back={{ href: "/shipments/files", label: "رجوع إلى الملفات" }}
        actions={upload && <ColumnsButton upload={upload} />}
        {...(upload && { download: { name: "shipment-upload", filters: { id } } })}
      >
        {upload ? (
          <UploadFile onBlocked={() => setBlocked(true)} upload={upload} />
        ) : (
          <Panel>
            <ListState query={query} empty={query.isError} emptyText="" />
          </Panel>
        )}
      </Page>
    </UploadEditing.Provider>
  );
}
