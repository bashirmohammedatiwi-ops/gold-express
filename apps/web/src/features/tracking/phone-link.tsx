import { Phone } from "lucide-react";

export function PhoneLink({ phone, children }: { phone: string; children: string }) {
  return (
    <a
      href={`tel:${phone}`}
      className="raised inline-flex h-11.5 shrink-0 items-center justify-center gap-2 rounded-control bg-brand px-4 font-bold text-white hover:bg-brand-deep"
    >
      <Phone aria-hidden className="size-5" />
      {children}
    </a>
  );
}
