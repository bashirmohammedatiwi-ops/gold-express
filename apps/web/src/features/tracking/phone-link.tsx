import clsx from "clsx";
import { Phone } from "lucide-react";

export function PhoneLink({
  phone,
  isIcon = false,
  children,
}: {
  phone: string;
  /** بجانب اسم صاحبه: تكفي العلامة */
  isIcon?: boolean;
  children: string;
}) {
  return (
    <a
      href={`tel:${phone}`}
      aria-label={isIcon ? children : undefined}
      className={clsx(
        "inline-flex shrink-0 items-center justify-center gap-2 rounded-control bg-brand font-bold text-white hover:brightness-90",
        isIcon ? "h-14 w-14 @max-[13em]:w-full" : "h-12 px-4",
      )}
    >
      <Phone aria-hidden className={isIcon ? "size-6" : "size-5"} />
      <span className={isIcon ? "@min-[13em]:hidden" : ""}>{children}</span>
    </a>
  );
}
