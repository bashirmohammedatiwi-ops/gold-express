"use client";

import { UPLOAD_LIMITS, type Upload } from "@dahab/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { FileSpreadsheet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChooseOption, NamedOptions } from "@/components/choices";
import { FilePick } from "@/components/file-pick";
import {
  Button,
  Dot,
  FormError,
  fieldErrors,
  Panel,
  PanelTitle,
  Row,
  Rows,
  SelectField,
} from "@/components/ui";
import { queryString } from "@/lib/api";
import { formatMoment } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { own, ownFile } from "../api";
import { useMember } from "../queries";
import { NEW_ORDER } from "../shell/nav";
import { PortalPage } from "../shell/page";
import { stateOfUpload, UPLOADS, uploadsQuery } from "./queries";

/** طلبات كثيرة بملف واحد: يرفعه كما هو، أو يبدأ من نموذجنا. لا يُضاف شيء قبل أن يراجعه */
export function UploadsPage() {
  const router = useRouter();
  const { stores } = useMember();
  const [storeId, setStoreId] = useState("");
  const template = useMutation({ mutationFn: () => ownFile(`/merchant-app${UPLOADS}/template`) });
  const upload = useSave((file: File) =>
    own<Upload>(`${UPLOADS}${queryString({ name: file.name, store: storeId })}`, {
      method: "POST",
      body: file,
    }),
  );
  const asksStore = stores.length > 1;
  const errors = fieldErrors(upload.error);
  return (
    <PortalPage
      narrow
      title="طلبات من Excel"
      description="ارفع ملفك كما هو"
      back={{ href: NEW_ORDER, label: "طلب جديد" }}
    >
      <Panel className="grid gap-5 p-5">
        <ol className="grid list-decimal gap-1 ps-5">
          <li>ارفع ملف طلباتك كما هو، ونحن نعرف أعمدته.</li>
          <li>ترى ما نقص في كل سطر قبل أن يُضاف طلب واحد.</li>
          <li>الصحيح تضيفه بضغطة، والناقص تصححه وترفعه.</li>
        </ol>
        {asksStore && (
          <div className="sm:max-w-sm">
            <SelectField
              label="من أي متجر؟"
              value={storeId}
              onChange={(event) => setStoreId(event.target.value)}
              error={errors.store}
            >
              <ChooseOption />
              <NamedOptions items={stores} />
            </SelectField>
          </div>
        )}
        {errors.file && (
          <p role="alert" className="text-bad">
            {errors.file}
          </p>
        )}
        <FormError error={upload.error ?? template.error} />
        <div className="flex flex-wrap items-center gap-2.5">
          {asksStore && storeId === "" ? (
            <p className="text-muted">اختر المتجر، ثم اختر الملف.</p>
          ) : (
            <FilePick
              label="اختر الملف"
              name="ملف الطلبات"
              accept=".xlsx,.xls,.csv"
              variant="gold"
              size="main"
              busy={upload.isPending}
              onPick={(file) =>
                upload.mutate(file, { onSuccess: ({ id }) => router.push(`/uploads/${id}`) })
              }
            />
          )}
          <Button
            variant="quiet"
            busy={template.isPending}
            onClick={() => template.mutate(undefined)}
          >
            <FileSpreadsheet aria-hidden className="size-5" />
            ليس عندي ملف، أعطني نموذجاً
          </Button>
        </div>
      </Panel>
      <Before />
    </PortalPage>
  );
}

function Before() {
  const uploads = useQuery(uploadsQuery).data ?? [];
  if (uploads.length === 0) return null;
  return (
    <Panel>
      <PanelTitle>ملفاتك في آخر {UPLOAD_LIMITS.days} أيام</PanelTitle>
      <Rows>
        {uploads.map((upload) => {
          const { tone, text } = stateOfUpload(upload);
          return (
            <Row
              key={upload.id}
              href={`/uploads/${upload.id}`}
              mark={<Dot tone={tone} />}
              title={upload.name}
              detail={[text, formatMoment(upload.createdAt), upload.storeName, upload.byName]
                .filter(Boolean)
                .join("، ")}
            />
          );
        })}
      </Rows>
    </Panel>
  );
}
