import { AlertTriangle, RefreshCw } from "lucide-react";
import Link from "next/link";
import { Button, Notice, textLink } from "@/components/ui";
import { isOffline, RequestError } from "@/lib/api";

type Query = {
  isPending: boolean;
  isError: boolean;
  isFetching: boolean;
  isPaused: boolean;
  refetch: (options: { cancelRefetch: false }) => Promise<unknown>;
};

/** تُجمع الحالة محلياً في كل رسم، من نفس نتائج اللوحة ونطاقها دون اشتراكات إضافية. */
export type Health = {
  pending: string[];
  failed: { label: string; retry: Query["refetch"] }[];
  partial: { label: string; href: string }[];
};
export const newHealth = (): Health => ({ pending: [], failed: [], partial: [] });

export function track(health: Health, label: string, enabled: boolean, query: Query) {
  if (!enabled) return;
  if (query.isPaused || (query.isError && !query.isFetching)) {
    health.failed.push({ label, retry: query.refetch });
  } else if (query.isPending || query.isError) health.pending.push(label);
}

export function incomplete(health: Health) {
  return health.failed.length + health.pending.length + health.partial.length > 0;
}

export function DecisionHealth({ health }: { health: Health }) {
  if (!incomplete(health)) return null;
  const { failed, pending, partial } = health;
  return (
    <div className="mx-4 mb-3 grid min-w-0 gap-2 rounded-control bg-sand p-3 text-sm">
      {failed.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="status" className="min-w-0 flex-1 basis-56">
            <strong className="flex items-center gap-1.5">
              <AlertTriangle aria-hidden className="size-4 shrink-0 text-gold-text" />
              تعذّر تحديث بعض المهام
            </strong>
            <p className="mt-1 text-muted">{failed.map((f) => f.label).join("، ")}</p>
          </div>
          <Button
            variant="secondary"
            onClick={() => {
              for (const item of failed) void item.retry({ cancelRefetch: false });
            }}
          >
            <RefreshCw aria-hidden className="size-4" />
            إعادة المحاولة
          </Button>
        </div>
      )}
      {pending.length > 0 && (
        <p role="status" className="text-muted">
          جارٍ التحقق من المهام المتبقية…
        </p>
      )}
      {partial.length > 0 && (
        <div role="status">
          <b>المعروض من الصفحة الأولى فقط. افتح القائمة للمراجعة.</b>
          <ul>
            {partial.map(({ label, href }) => (
              <li key={href}>
                <Link href={href} prefetch={false} className={textLink}>
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** نحتفظ بأرقام اليوم عند فقد الاتصال فقط، ولا نستعملها بعد ردّ رفض أو بيانات غير صالحة. */
export function lostConnection(error: unknown) {
  return error instanceof RequestError && error.status === 0 && isOffline(error);
}
export const OfflineDecisions = () => (
  <Notice tone="warn">آخر قراءة محفوظة. لا يمكن التحقق من المهام دون اتصال.</Notice>
);
