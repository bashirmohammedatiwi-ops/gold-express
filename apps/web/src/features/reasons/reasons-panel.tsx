import { REASON_KINDS, type Reason, type ReasonKind } from "@dahab/shared";
import { Plus } from "lucide-react";
import { Badge, Button, Panel, PanelTitle } from "@/components/ui";
import { whatFollows } from "./reason-text";

/** ما تفتحه نافذة السبب: سبب موجود، أو جديد من هذا النوع، أو تفصيل تحت سبب */
export type ReasonTarget = { change: Reason } | { add: ReasonKind } | { under: Reason };

export function ReasonsPanel({
  kind,
  reasons,
  canWrite,
  onOpen,
}: {
  kind: ReasonKind;
  reasons: readonly Reason[];
  canWrite: boolean;
  onOpen: (target: ReasonTarget) => void;
}) {
  const mains = reasons.filter((r) => r.kind === kind && r.parentId === null);
  return (
    <Panel>
      <PanelTitle
        aside={
          canWrite && (
            <Button
              variant={kind === "failure" ? "primary" : "secondary"}
              onClick={() => onOpen({ add: kind })}
            >
              <Plus aria-hidden className="size-4" />
              سبب جديد
            </Button>
          )
        }
      >
        {REASON_KINDS[kind]}
      </PanelTitle>
      <ul className="mx-5 divide-y divide-line pb-2">
        {mains.map((main) => (
          <li key={main.id} className="py-3.5">
            <div className="flex items-center justify-between gap-3">
              <span>
                <Name reason={main} />
                <span className="block text-xs text-muted">{whatFollows(main)}</span>
              </span>
              {canWrite && (
                <span className="flex shrink-0 flex-wrap justify-end">
                  <Button
                    variant="quiet"
                    aria-label={`تفصيل جديد تحت ${main.label}`}
                    onClick={() => onOpen({ under: main })}
                  >
                    <Plus aria-hidden className="size-4" />
                    تفصيل
                  </Button>
                  <Button
                    variant="quiet"
                    aria-label={`تعديل ${main.label}`}
                    onClick={() => onOpen({ change: main })}
                  >
                    تعديل
                  </Button>
                </span>
              )}
            </div>
            <Details
              of={main}
              details={reasons.filter((r) => r.parentId === main.id)}
              canWrite={canWrite}
              onOpen={onOpen}
            />
          </li>
        ))}
      </ul>
    </Panel>
  );
}

const Name = ({ reason: { label, isActive } }: { reason: Reason }) => (
  <span className="flex flex-wrap items-center gap-2 font-semibold">
    {label}
    {!isActive && <Badge>لا يظهر للمندوب</Badge>}
  </span>
);

/** تفصيل السبب أسطر قصيرة تحته، وكل واحد يُفتح لتعديله */
function Details({
  of,
  details,
  canWrite,
  onOpen,
}: {
  of: Reason;
  details: readonly Reason[];
  canWrite: boolean;
  onOpen: (target: ReasonTarget) => void;
}) {
  if (details.length === 0) return null;
  return (
    <ul aria-label={`تفصيل ${of.label}`} className="mt-1.5 flex flex-wrap items-center gap-2">
      {details.map((detail) => (
        <li key={detail.id}>
          {canWrite ? (
            <Button
              variant="secondary"
              aria-label={`تعديل ${detail.label}`}
              onClick={() => onOpen({ change: detail })}
            >
              <Name reason={detail} />
            </Button>
          ) : (
            <Name reason={detail} />
          )}
        </li>
      ))}
    </ul>
  );
}
