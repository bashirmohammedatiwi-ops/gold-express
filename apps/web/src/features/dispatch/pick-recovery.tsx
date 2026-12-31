import { CircleCheck, ClipboardCheck, RefreshCw } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { dayName } from "./dispatch-day";
import type { usePickRecovery } from "./use-pick-recovery";

export function StorageWarning() {
  return (
    <p role="alert" className="rounded-control bg-gold-wash px-3 py-2 text-gold-text">
      تعذّر حفظ محاولة الإسناد على الجهاز. لا تغادر الصفحة أو تحدّثها قبل التحقق من النتيجة.
    </p>
  );
}

/** لا يعمل الماسح أثناء الاستعادة. التحقق قراءة، والعودة للقائمة لا تُرسل طلب إسناد. */
export function RecoveryScreen({
  recovery,
  courierName,
  day,
  back,
}: {
  recovery: ReturnType<typeof usePickRecovery>;
  courierName: string;
  day: string;
  back: string;
}) {
  const { checked, checking, pending, confirmed, remaining, error } = recovery;
  const complete = checked && remaining === 0 && !error;
  return (
    <main className="flex min-h-dvh items-center justify-center bg-sand p-4">
      <section className="card w-full min-w-0 max-w-xl overflow-hidden">
        <header className="on-blue flex items-center justify-between gap-3 bg-hero px-4 py-5 sm:px-6">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl">استعادة دفعة الإسناد</h1>
            <p className="mt-1 text-sm text-on-brand-muted wrap-anywhere">
              <bdi>{courierName}</bdi> · {dayName(day)}
            </p>
          </div>
          <ButtonLink href={back} prefetch={false}>
            رجوع
          </ButtonLink>
        </header>
        <div className="grid gap-4 p-4 sm:p-6">
          <div role="status" aria-atomic="true" className="grid gap-3">
            <h2 className="flex items-center gap-2 text-lg">
              {complete ? (
                <CircleCheck aria-hidden className="size-6 shrink-0 text-good" />
              ) : (
                <ClipboardCheck aria-hidden className="size-6 shrink-0 text-link" />
              )}
              {complete
                ? "تأكّد إسناد كل الشحنات المرسلة"
                : checked
                  ? "بقيت شحنات تحتاج مراجعتك"
                  : "لم تصل نتيجة الإسناد"}
            </h2>
            {!checked ? (
              <p>
                عدد الشحنات في المحاولة: <b>{formatNumber(pending)}</b>. قد يكون الإسناد قد تمّ
                بالفعل. تحقّق من النتيجة قبل متابعة المسح.
              </p>
            ) : (
              <>
                <dl className="grid grid-cols-2 gap-3">
                  <div className="rounded-control bg-sand p-3">
                    <dt className="text-sm text-muted">تأكّد إسنادها</dt>
                    <dd className="figure text-3xl text-good">{formatNumber(confirmed)}</dd>
                  </div>
                  <div className="rounded-control bg-sand p-3">
                    <dt className="text-sm text-muted">غير مؤكدة</dt>
                    <dd className="figure text-3xl">{formatNumber(remaining)}</dd>
                  </div>
                </dl>
                <p>
                  {complete
                    ? "سنزيل المؤكدة فقط. تبقى في القائمة أي شحنة لم تُرسل للتنفيذ."
                    : "قد يكون الطلب قيد التنفيذ أو نُقلت شحنات لمندوب آخر. تحقّق مجدداً أو أعد غير المؤكدة وحدها إلى القائمة لمراجعتها."}
                </p>
              </>
            )}
            <p className="text-sm text-muted">
              {checking
                ? "جارٍ التحقق من حالة الإسناد…"
                : "نتحقق من طلبك ومن بقاء الشحنة في خطة المندوب الآن. لا نؤكد يوم الإسناد ولا نعيد التنفيذ."}
            </p>
          </div>
          {!recovery.stored && <StorageWarning />}
          {error && (
            <p role="alert" className="rounded-control bg-bad-wash p-3 text-bad wrap-anywhere">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2 max-sm:flex-col sm:*:grow">
            {!complete && (
              <Button
                variant={checked ? "secondary" : "primary"}
                busy={checking}
                onClick={() => void recovery.check()}
              >
                <RefreshCw aria-hidden className="size-4" />
                {checked ? "تحقّق مجدداً" : "تحقّق من الإسناد"}
              </Button>
            )}
            {checked && (
              <Button disabled={checking || !!error} onClick={() => recovery.review()}>
                {complete ? "إنهاء الاستعادة" : "راجع غير المؤكد"}
              </Button>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
