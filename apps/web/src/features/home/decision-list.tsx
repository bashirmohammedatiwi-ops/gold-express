import clsx from "clsx";
import { CircleCheck } from "lucide-react";
import { ButtonLink } from "@/components/ui";
import type { Decision } from "./decisions";

const WASH = {
  bad: "bg-bad-wash text-bad",
  warn: "bg-gold-wash text-gold-text",
  brand: "bg-brand-tint text-link",
};

export function DecisionList({ items }: { items: Decision[] }) {
  if (items.length === 0) {
    return (
      <p className="flex items-center gap-2 px-5 py-10 text-good">
        <CircleCheck aria-hidden className="size-5" />
        لا شيء ينتظر قراراً الآن.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-line">
      {items.map(({ key, icon: Icon, tone, title, detail, action, href }) => (
        <li key={key} className="flex items-center gap-3.5 px-5 py-3.5">
          <span
            className={clsx("grid size-10 shrink-0 place-items-center rounded-control", WASH[tone])}
          >
            <Icon aria-hidden className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{title}</span>
            <span className="block text-xs text-muted">{detail}</span>
          </span>
          <ButtonLink href={href}>{action}</ButtonLink>
        </li>
      ))}
    </ul>
  );
}
