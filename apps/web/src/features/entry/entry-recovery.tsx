import { CloudAlert, RefreshCw } from "lucide-react";
import { Button, Callout } from "@/components/ui";
import { isOffline, RequestError } from "@/lib/api";
import type { Save } from "./entry-form";

export const originChanged = (error: unknown) =>
  error instanceof RequestError &&
  ((error.status === 409 && error.code === "origin_changed") ||
    (error.status === 422 && !!(error.fields.merchantId || error.fields.storeId)));

/** رفض الحقل جواب حاسم، أما انقطاع الرد فلا يخبرنا إن كانت المعاملة قد اكتملت. */
export const uncertainEntry = (error: unknown) =>
  isOffline(error) ||
  (error instanceof RequestError &&
    (error.status === 408 || error.status === 429 || error.status >= 500));

export function EntryRecovery({ save }: { save: Save }) {
  const attempt = save.variables;
  if (!attempt || !uncertainEntry(save.error)) return null;
  return (
    <Callout
      icon={CloudAlert}
      title={<span role="alert">لم يصل تأكيد حفظ الوصل</span>}
      detail={
        <div className="grid gap-1">
          {attempt.written.reference && (
            <b>
              رقم الوصل <bdi className="break-all">{attempt.written.reference}</bdi>
            </b>
          )}
          {save.error instanceof RequestError && save.error.status === 429 && (
            <b>طلبات كثيرة. انتظر قليلاً قبل إعادة التحقق.</b>
          )}
          <p>
            أبقِ الصفحة مفتوحة. عند التحقق سنرسل البيانات نفسها. إذا حُفظ الوصل فسيعود رقمه دون إنشاء
            شحنة أخرى.
          </p>
        </div>
      }
      actions={
        <Button autoFocus variant="gold" onClick={() => save.mutate(attempt)}>
          <RefreshCw aria-hidden className="size-4" />
          تحقّق من حفظ الوصل
        </Button>
      }
    />
  );
}
