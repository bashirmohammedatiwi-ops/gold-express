import { CircleCheck } from "lucide-react";
import { ButtonLink, IconTile, Row, Rows } from "@/components/ui";
import type { Decision } from "./decisions";

/** أثقلها أولاً. withGold حيث لا زر ذهبي غيره في الشاشة */
export function DecisionList({
  items,
  withGold = false,
}: {
  items: Decision[];
  withGold?: boolean;
}) {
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
      {items.map(({ key, icon, tone, title, detail, action, href }, index) => (
        <Row
          key={key}
          mark={<IconTile icon={icon} tone={tone} />}
          title={title}
          detail={detail}
          aside={
            <ButtonLink href={href} variant={withGold && index === 0 ? "gold" : "secondary"}>
              {action}
            </ButtonLink>
          }
        />
      ))}
    </Rows>
  );
}
