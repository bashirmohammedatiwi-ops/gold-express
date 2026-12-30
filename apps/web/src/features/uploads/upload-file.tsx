"use client";

import { canQuickEnter, counted, type StaffUpload } from "@dahab/shared";
import { useState } from "react";
import {
  BigAmount,
  Button,
  Dialog,
  FormError,
  Notice,
  Panel,
  PanelTitle,
  WorkPanel,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";
import { ColumnsForm } from "./columns-form";
import { UploadLines } from "./upload-lines";
import { useCreate } from "./use-create";

/** ملف بعد قراءته: أعمدته إذا لم نعرفها، ثم الجاهز بزر واحد، ثم أسطره لتُصحح */
export function UploadFile({ upload }: { upload: StaffUpload }) {
  if (upload.missing.length > 0) {
    return (
      <Panel waiting>
        <PanelTitle>اختر أعمدة هذا الملف</PanelTitle>
        <div className="px-5 pb-5">
          <p className="mb-4 text-muted">لم نعرف كل أعمدته من أسمائها. اختر اللازم مرة واحدة.</p>
          <ColumnsForm upload={upload} />
        </div>
      </Panel>
    );
  }
  return (
    <>
      <CreatePanel upload={upload} />
      {upload.created > 0 && upload.created < upload.rows && (
        <Notice tone="neutral">
          أُنشئت {formatNumber(upload.created)} من {formatNumber(upload.rows)}. أكمل من هذا الملف دون
          رفعه مجدداً. تبقى الشحنات المنشأة كما هي.
        </Notice>
      )}
      <UploadLines upload={upload} />
    </>
  );
}

function CreatePanel({ upload }: { upload: StaffUpload }) {
  const permitted = canQuickEnter(useMe());
  const { create, progress } = useCreate(upload.id);
  const { ready, doubtful, created, withoutArea } = upload;
  const all = ready + created + (create.variables ? doubtful : 0);
  // انتهى الملف أو كله مرفوض: الأعداد فوق الأسطر تكفي
  if (ready + doubtful === 0 && !create.error) return null;
  if (!permitted)
    return (
      <Notice tone="warn">
        يمكنك مراجعة الأسطر وتصحيحها. تحتاج صلاحية قراءة الشحنات أو تخزينها أو حملها مع الكتابة
        لإنشاء الشحنات.
      </Notice>
    );
  return (
    <WorkPanel
      actions={
        <>
          <FormError error={create.error} />
          {ready > 0 && (
            <Button
              variant="gold"
              size="main"
              disabled={create.isPending}
              onClick={() => create.mutate(false)}
            >
              {progress
                ? `أُنشئت ${formatNumber(progress.created)} من ${formatNumber(all)}…`
                : `أنشئ ${counted(ready, "shipment", "object")}`}
            </Button>
          )}
          {doubtful > 0 && (
            <Button
              variant="secondary"
              size="main"
              disabled={create.isPending}
              onClick={() => create.mutate(true)}
            >
              {ready > 0 ? "أنشئها مع المتشابهة" : `أنشئ المتشابهة: ${formatNumber(doubtful)}`}
            </Button>
          )}
        </>
      }
    >
      <BigAmount label="جاهزة للإنشاء">{formatNumber(ready)}</BigAmount>
      <p className="text-sm">يشمل الإنشاء كل الأسطر الجاهزة في الملف، حتى ما لا يظهر في التصفية.</p>
      <Thousands upload={upload} />
      {doubtful > 0 && (
        <Notice tone="warn">
          {formatNumber(doubtful)} تشبه شحنات أُنشئت أو أسطراً قبلها. راجعها أولاً، فقد تكون الطلب نفسه
          مرتين.
        </Notice>
      )}
      {withoutArea > 0 && (
        <Notice tone="neutral">
          {formatNumber(withoutArea)} منها منطقتها غير معروفة عندنا. تُنشأ ويحددها فرع الوجهة، وأسرع
          منه أن تصححها هنا.
        </Notice>
      )}
    </WorkPanel>
  );
}

/** كتب 45 وقصد 45,000: يُسأل مرة، ولا نخمن */
function Thousands({ upload }: { upload: StaffUpload }) {
  const save = useSave(() =>
    api(`/shipment-uploads/${upload.id}/columns`, {
      method: "PUT",
      body: { columns: upload.columns, inThousands: true },
    }),
  );
  if (!upload.asksThousands || upload.inThousands || upload.created > 0) return null;
  return (
    <Notice tone="warn">
      <div className="flex flex-wrap items-center justify-between gap-3">
        كل المبالغ في الملف أقل من 1,000. هل كُتبت بالألف؟
        <Button variant="secondary" busy={save.isPending} onClick={() => save.mutate(undefined)}>
          نعم، 45 تعني 45,000
        </Button>
      </div>
      <FormError error={save.error} />
    </Notice>
  );
}

/** بعد أن عرفنا الأعمدة: لمن رأى أن عموداً وُضع في غير مكانه */
export function ColumnsButton({ upload }: { upload: StaffUpload }) {
  const [open, setOpen] = useState(false);
  if (upload.missing.length > 0 || upload.created > 0) return null;
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        أعمدة الملف
      </Button>
      {open && (
        <Dialog title="أعمدة الملف" onClose={() => setOpen(false)} wide>
          <ColumnsForm upload={upload} onSaved={() => setOpen(false)} />
        </Dialog>
      )}
    </>
  );
}
