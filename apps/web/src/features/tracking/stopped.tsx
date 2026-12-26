import { TRACK_TRIES } from "@dahab/shared";
import { RequestError } from "@/lib/api";
import { PhoneLink } from "./phone-link";

export const isLinkStopped = (error: unknown): boolean =>
  error instanceof RequestError && error.code === "link_stopped";

/** بعد أرقام خاطئة متكررة. موظف يتأكد منه بالهاتف ويفتحه */
export function Stopped({ what, phone }: { what: string; phone: string | null }) {
  return (
    <section className="card flex flex-col gap-3 p-4.5">
      <h2 className="text-lg">توقف {what} على هذا الرابط</h2>
      <p>كُتبت أرقام خاطئة {TRACK_TRIES} مرات. اتصل بنا لنتأكد منك ونفتحه لك.</p>
      <p className="text-muted">تتبع شحنتك يعمل كالمعتاد.</p>
      {phone && <PhoneLink phone={phone}>اتصل بنا</PhoneLink>}
    </section>
  );
}
