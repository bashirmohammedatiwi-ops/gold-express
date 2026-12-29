"use client";

import {
  counted,
  inOrderWords,
  type OwnHandover,
  type OwnHandoverFlaw,
  type OwnHandoverItem,
  RETURN_FLAWS,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Hourglass } from "lucide-react";
import { type ReactNode, useState } from "react";
import {
  Button,
  Dot,
  FormError,
  ListState,
  Notice,
  Panel,
  PanelTitle,
  Row,
  Rows,
  StateNote,
} from "@/components/ui";
import { formatMoment, formatMoney, formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { send } from "../api";
import { useCan } from "../queries";
import { PortalPage } from "../shell/page";
import { FlawDialog } from "./flaw-dialog";
import { ownHandoverQuery } from "./queries";

/** كشف واحد: يؤكد ما أخذه المندوب أو يستلم رواجعه. وبعد التأكيد يبقى سنداً يُقرأ */
export function OneHandover({ id }: { id: number }) {
  const query = useQuery(ownHandoverQuery(id));
  const sheet = query.data;
  const isReturn = sheet?.kind === "return";
  return (
    <PortalPage
      narrow
      download={{ name: "my-handover", filters: { id } }}
      title={!sheet ? "عدّ المندوب" : isReturn ? "رواجع رجعت إليك" : "ما أخذه المندوب"}
      description={
        sheet &&
        [
          sheet.courierName ? `المندوب ${sheet.courierName}` : "من فرعنا",
          formatMoment(sheet.at),
          sheet.storeName,
        ]
          .filter(Boolean)
          .join("، ")
      }
      back={
        isReturn
          ? { href: "/returns", label: "إلى الراجع" }
          : { href: "/handover", label: "إلى للمندوب" }
      }
    >
      {sheet ? (
        <Sheet sheet={sheet} />
      ) : (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
    </PortalPage>
  );
}

function Sheet({ sheet }: { sheet: OwnHandover }) {
  if (sheet.status === "counting") {
    return (
      <Panel>
        <StateNote
          icon={Hourglass}
          title="المندوب يعدّها الآن"
          detail="عدّوها معاً. يظهر العدد هنا حين يرسله."
        />
      </Panel>
    );
  }
  if (sheet.status === "cancelled") {
    return <Notice tone="neutral">أُلغي هذا العدّ، فلم يخرج به شيء من عندك.</Notice>;
  }
  if (sheet.status === "done") return <Done sheet={sheet} />;
  return sheet.kind === "pickup" ? (
    <ConfirmPickup sheet={sheet} />
  ) : (
    <ConfirmReturn sheet={sheet} />
  );
}

const useAnswer = (sheet: OwnHandover) =>
  useSave((answer: { agrees: boolean; flaws: OwnHandoverFlaw[] }) =>
    send(`/handovers/${sheet.id}/answer`, { ...answer, count: sheet.count }),
  );

function ConfirmPickup({ sheet }: { sheet: OwnHandover }) {
  const save = useAnswer(sheet);
  const { left, items, count } = sheet;
  return (
    <>
      <Panel waiting className="grid gap-4 p-5 text-center sm:p-7">
        <div>
          <p>عدّ المندوب من عندك</p>
          <p className="figure text-7xl leading-tight">{formatNumber(count)}</p>
          <p className="text-muted">عدّها معه قبل أن تؤكد. بعد التأكيد تصير عندنا.</p>
        </div>
        <FormError error={save.error} />
        <div className="mx-auto grid w-full max-w-md gap-2.5">
          <Button
            variant="gold"
            size="main"
            busy={save.isPending}
            onClick={() => save.mutate({ agrees: true, flaws: [] })}
          >
            نعم، أخذ {formatNumber(count)}
          </Button>
          <Button
            variant="secondary"
            disabled={save.isPending}
            onClick={() => save.mutate({ agrees: false, flaws: [] })}
          >
            العدد مختلف، ليعدّها ثانية
          </Button>
        </div>
      </Panel>
      {left.length > 0 && (
        <Items items={left} title={`لم يأخذها، وتبقى عندك (${formatNumber(left.length)})`} />
      )}
      <Items items={items} title={`ما عدّه (${formatNumber(count)})`} />
    </>
  );
}

function ConfirmReturn({ sheet }: { sheet: OwnHandover }) {
  const save = useAnswer(sheet);
  const [flaws, setFlaws] = useState<Record<string, OwnHandoverFlaw>>({});
  const [marking, setMarking] = useState<OwnHandoverItem>();
  const found = Object.values(flaws);
  const good = sheet.count - found.length;
  return (
    <>
      <p>
        افتحها وعدّها {sheet.courierName ? "أمام المندوب" : "في الفرع"}. ما فيه مشكلة قل ما هي، وغيره
        سليم.
      </p>
      <Items
        items={sheet.items}
        title={`رجع إليك ${counted(sheet.count, "request", "object")}`}
        markOf={({ number }) => flaws[number]?.flaw}
        actionOf={(item) => (
          <Button
            variant="quiet"
            aria-label={`مشكلة في طلب ${item.recipientName ?? item.number}`}
            onClick={() => setMarking(item)}
          >
            {flaws[item.number] ? "غيّرها" : "فيه مشكلة"}
          </Button>
        )}
      />
      <FormError error={save.error} />
      <Button
        variant="gold"
        size="main"
        busy={save.isPending}
        onClick={() => save.mutate({ agrees: true, flaws: found })}
      >
        {found.length === 0
          ? `استلمت ${formatNumber(good)}، كلها سليمة`
          : `استلمت ${formatNumber(good)} سليمة، و${formatNumber(found.length)} فيها مشكلة`}
      </Button>
      {marking && (
        <FlawDialog
          item={marking}
          before={flaws[marking.number]}
          onSave={(flaw) => {
            setFlaws({ ...flaws, [marking.number]: flaw });
            setMarking(undefined);
          }}
          onClear={() => {
            const { [marking.number]: _, ...others } = flaws;
            setFlaws(others);
            setMarking(undefined);
          }}
          onClose={() => setMarking(undefined)}
        />
      )}
    </>
  );
}

/** أُكّد. ما كُتب بلا تأكيد من فريقه له أن يعترض عليه حتى موعده */
function Done({ sheet }: { sheet: OwnHandover }) {
  const mayObject = useCan("shipments.handover") && sheet.objectBy !== null;
  const [marking, setMarking] = useState<OwnHandoverItem>();
  const object = useSave((flaw: OwnHandoverFlaw) =>
    send(`/handovers/${sheet.id}/objections`, flaw),
  );
  return (
    <>
      <Notice tone="good">
        {sheet.confirmedByName
          ? `أكّد العدد ${sheet.confirmedByName}${sheet.byApp ? "" : "، بلا تطبيق"}.`
          : "أُكّد العدد."}
      </Notice>
      {mayObject && sheet.objectBy && (
        <Notice tone="warn">
          إذا نقص شيء أو وصل تالفاً فقل ذلك قبل {formatMoment(sheet.objectBy)}.
        </Notice>
      )}
      <Items
        items={sheet.items}
        title={counted(sheet.count, "request")}
        markOf={({ flaw }) => flaw ?? undefined}
        actionOf={
          mayObject
            ? (item) =>
                !item.flaw && (
                  <Button
                    variant="quiet"
                    aria-label={`مشكلة في طلب ${item.recipientName ?? item.number}`}
                    onClick={() => setMarking(item)}
                  >
                    فيه مشكلة
                  </Button>
                )
            : undefined
        }
      />
      {marking && (
        <FlawDialog
          item={marking}
          save={object}
          onSave={(flaw) => object.mutate(flaw, { onSuccess: () => setMarking(undefined) })}
          onClose={() => setMarking(undefined)}
        />
      )}
    </>
  );
}

function Items({
  items,
  title,
  markOf,
  actionOf,
}: {
  items: readonly OwnHandoverItem[];
  title: string;
  markOf?: (item: OwnHandoverItem) => OwnHandoverItem["flaw"] | undefined;
  actionOf?: ((item: OwnHandoverItem) => ReactNode) | undefined;
}) {
  return (
    <Panel>
      <PanelTitle>{title}</PanelTitle>
      <Rows>
        {items.map((item) => {
          const flaw = markOf?.(item);
          return (
            <Row
              key={item.number}
              mark={<Dot tone={flaw ? "bad" : "good"} />}
              title={item.recipientName ?? item.number}
              detail={
                <>
                  {[item.areaName, formatMoney(item.codAmount)].filter(Boolean).join("، ")}
                  {flaw && (
                    <b className="text-bad">
                      {" · "}
                      {inOrderWords(RETURN_FLAWS[flaw])}
                      {item.note && `: ${item.note}`}
                    </b>
                  )}
                </>
              }
              aside={actionOf?.(item)}
            />
          );
        })}
      </Rows>
    </Panel>
  );
}
