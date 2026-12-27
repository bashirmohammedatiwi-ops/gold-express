"use client";

import {
  CARRIER_MEANINGS,
  type CarrierFile,
  type CarrierMeaning,
  type CarrierStatuses,
  counted,
  FAILURE_REASONS,
  type FailureReason,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ChooseOption, LabelOptions } from "@/components/choices";
import { Page } from "@/components/page";
import {
  Button,
  Dialog,
  FilterSelect,
  FormActions,
  FormError,
  Headline,
  ListState,
  Notice,
  Panel,
  PanelTitle,
  Row,
  Rows,
  Table,
} from "@/components/ui";
import { api } from "@/lib/api";
import { carrierStatusesQuery } from "@/lib/carrier-queries";
import { formatMoment, formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { backToFile } from "./with-carrier";

type StatusRow = CarrierStatuses["statuses"][number];
interface Chosen {
  meaning: CarrierMeaning;
  reason: FailureReason | null;
}
const isWhole = (one: Chosen | undefined): one is Chosen =>
  one !== undefined && (one.meaning !== "failed" || one.reason !== null);

const meaningText = ({ meaning, reason }: StatusRow): string => {
  if (!meaning) return "";
  return reason
    ? `${CARRIER_MEANINGS[meaning]}: ${FAILURE_REASONS[reason]}`
    : CARRIER_MEANINGS[meaning];
};

const useSaveStatuses = (id: number) =>
  useSave((statuses: (Chosen & { code: string })[]) =>
    api(`/carriers/${id}/statuses`, { method: "PUT", body: { statuses } }),
  );

/** ماذا تعني كلمات نظامها عندنا. الجديدة أولاً، ولا نقترح لها معنى */
export function CarrierStatusesView({ carrier }: { carrier: CarrierFile }) {
  const query = useQuery(carrierStatusesQuery(carrier.id));
  const statuses = query.data?.statuses ?? [];
  const refused = query.data?.refused ?? [];
  const fresh = statuses.filter(({ meaning }) => meaning === null);
  const known = statuses.filter(({ meaning }) => meaning !== null);
  const [editing, setEditing] = useState<StatusRow>();
  return (
    <Page
      title="ماذا تعني حالاتها؟"
      description={carrier.name}
      back={backToFile(carrier)}
      header={
        <Headline
          value={formatNumber(fresh.length)}
          label="جديدة بلا معنى"
          figures={[
            {
              label: "شحنات تنتظرها",
              value: formatNumber(fresh.reduce((sum, { waiting }) => sum + waiting, 0)),
            },
            { label: "معروفة", value: formatNumber(known.length) },
          ]}
        />
      }
    >
      {fresh.length > 0 && <Fresh carrier={carrier} statuses={fresh} />}
      <Panel>
        <PanelTitle>المعروفة</PanelTitle>
        {known.length > 0 && (
          <Table head={["حالتها", "معناها عندنا", ""]}>
            {known.map((status) => (
              <tr key={status.code}>
                <td className="font-semibold">
                  <bdi>{status.code}</bdi>
                </td>
                <td>{meaningText(status)}</td>
                <td className="text-end">
                  {carrier.can.manage && (
                    <Button
                      variant="quiet"
                      aria-label={`تغيير معنى ${status.code}`}
                      onClick={() => setEditing(status)}
                    >
                      تغيير
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
        <ListState
          query={query}
          empty={known.length === 0}
          emptyText="لا حالة معروفة بعد. تظهر هنا كل كلمة يرسلها نظامها."
        />
      </Panel>
      {refused.length > 0 && <Refused refused={refused} mayClose={carrier.can.follow} />}
      {editing && (
        <ChangeDialog id={carrier.id} status={editing} onClose={() => setEditing(undefined)} />
      )}
    </Page>
  );
}

function Fresh({ carrier, statuses }: { carrier: CarrierFile; statuses: StatusRow[] }) {
  const [chosen, setChosen] = useState<Record<string, Chosen | undefined>>({});
  const save = useSaveStatuses(carrier.id);
  const ready = statuses.flatMap(({ code, waiting }) => {
    const one = chosen[code];
    return isWhole(one) ? [{ code, waiting, ...one }] : [];
  });
  const waiting = ready.reduce((sum, one) => sum + one.waiting, 0);
  return (
    <Panel waiting className="bg-gold-wash!">
      <PanelTitle>حدد معنى الجديدة</PanelTitle>
      <div className="flex flex-col gap-4 px-5 pb-5">
        {statuses.map(({ code, waiting: count, firstSeenAt }) => (
          <div key={code} className="flex flex-wrap items-center justify-between gap-3">
            <p>
              <bdi className="block text-lg font-bold">{code}</bdi>
              <span className="text-xs text-muted">
                على {counted(count, "shipment", "object")}، أولها {formatMoment(firstSeenAt)}
              </span>
            </p>
            <MeaningFields
              code={code}
              chosen={chosen[code]}
              disabled={!carrier.can.manage}
              onChange={(next) => setChosen({ ...chosen, [code]: next })}
            />
          </div>
        ))}
        <p className="text-gold-text">
          {carrier.can.manage
            ? "لا نخمّن. اسأل الشركة إن لم تكن متأكداً، فالمعنى يسري على هذه الشحنات وعلى كل ما يأتي بعدها."
            : "الإدارة العامة تحدد المعنى بعد أن تسأل الشركة."}
        </p>
        <FormError error={save.error} />
        {carrier.can.manage && (
          <Button
            variant="gold"
            size="main"
            disabled={ready.length === 0}
            busy={save.isPending}
            onClick={() =>
              save.mutate(ready.map(({ code, meaning, reason }) => ({ code, meaning, reason })))
            }
          >
            {ready.length === 0
              ? "اختر المعنى أولاً"
              : `${ready.length === 1 ? "احفظ المعنى" : ready.length === 2 ? "احفظ المعنيين" : `احفظ ${formatNumber(ready.length)} معانٍ`}، وحدّث ${counted(waiting, "shipment", "object")}`}
          </Button>
        )}
      </div>
    </Panel>
  );
}

function MeaningFields({
  code,
  chosen,
  disabled = false,
  onChange,
}: {
  code: string;
  chosen: Chosen | undefined;
  disabled?: boolean;
  onChange: (chosen: Chosen) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2.5">
      <FilterSelect
        label={`معنى ${code}`}
        className="sm:w-60!"
        disabled={disabled}
        value={chosen?.meaning ?? ""}
        onChange={(event) =>
          onChange({ meaning: event.target.value as CarrierMeaning, reason: null })
        }
      >
        <ChooseOption />
        <LabelOptions labels={CARRIER_MEANINGS} />
      </FilterSelect>
      {chosen?.meaning === "failed" && (
        <FilterSelect
          label={`سبب ${code}`}
          className="sm:w-60!"
          value={chosen.reason ?? ""}
          onChange={(event) =>
            onChange({ meaning: "failed", reason: event.target.value as FailureReason })
          }
        >
          <ChooseOption />
          <LabelOptions labels={FAILURE_REASONS} />
        </FilterSelect>
      )}
    </div>
  );
}

function ChangeDialog({
  id,
  status,
  onClose,
}: {
  id: number;
  status: StatusRow;
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState<Chosen | undefined>(
    status.meaning ? { meaning: status.meaning, reason: status.reason } : undefined,
  );
  const save = useSaveStatuses(id);
  return (
    <Dialog
      title={`معنى ${status.code}`}
      description={`الآن: ${meaningText(status)}`}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (isWhole(chosen))
            save.mutate([{ code: status.code, ...chosen }], { onSuccess: onClose });
        }}
        className="grid gap-4"
      >
        <MeaningFields code={status.code} chosen={chosen} onChange={setChosen} />
        <Notice tone="neutral">
          يسري على ما يأتي بعد الحفظ فقط. ما وصل من قبل يبقى بالمعنى الذي طُبق عليه.
        </Notice>
        <FormActions save={save} label="غيّر المعنى" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

function Refused({
  refused,
  mayClose,
}: {
  refused: CarrierStatuses["refused"];
  mayClose: boolean;
}) {
  const seen = useSave((id: number) => api(`/carrier-updates/${id}/seen`, { method: "POST" }));
  return (
    <Panel id="refused">
      <PanelTitle>قالت ما لا يمكن أن يحدث</PanelTitle>
      <Rows>
        {refused.map(({ id, number, code, saidAt, problem }) => (
          <Row
            key={id}
            title={`${number}: ${code}`}
            detail={`${problem}، ${formatMoment(saidAt)}`}
            aside={
              mayClose && (
                <Button
                  variant="secondary"
                  busy={seen.isPending && seen.variables === id}
                  onClick={() => seen.mutate(id)}
                >
                  سألتها، أخفها
                </Button>
              )
            }
          />
        ))}
      </Rows>
      <FormError error={seen.error} />
    </Panel>
  );
}
