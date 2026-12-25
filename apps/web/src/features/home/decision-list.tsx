import { CircleCheck } from "lucide-react";
import { ButtonLink, IconTile, Row, Rows } from "@/components/ui";
import type { Decision } from "./decisions";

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
    <Rows>
      {items.map(({ key, icon, tone, title, detail, action, href }) => (
        <Row
          key={key}
          mark={<IconTile icon={icon} tone={tone} />}
          title={title}
          detail={detail}
          aside={<ButtonLink href={href}>{action}</ButtonLink>}
        />
      ))}
    </Rows>
  );
}
