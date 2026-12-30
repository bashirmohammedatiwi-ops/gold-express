"use client";

import { placeKey, type TripShipment } from "@dahab/shared";
import Link from "next/link";
import { useState } from "react";
import {
  Badge,
  Button,
  Pages,
  Panel,
  PanelTitle,
  SearchInput,
  Table,
  Toggle,
  textLink,
} from "@/components/ui";
import { amountText, formatMoment, formatNumber } from "@/lib/format";

const PAGE_SIZE = 50;
const plain = (text: string) => placeKey(text.toLowerCase().replace(/[ـً-ٰٟ]/g, ""));

/** الناقصة أولاً، ثم ما لم يصل من رحلة تُستلم الآن، لأنها ما يُبحث عنه */
export function ManifestPanel({
  shipments,
  isArriving,
}: {
  shipments: TripShipment[];
  isArriving: boolean;
}) {
  const [page, setPage] = useState(1);
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const term = plain(text);

  const isAwaited = ({ arrivedAt }: TripShipment) => isArriving && arrivedAt === null;
  const urgencyOf = (one: TripShipment) => (one.isMissing ? 2 : isAwaited(one) ? 1 : 0);
  // رحلة بلا أكياس، أو لم يُستلم منها شيء: لا عمود فارغ
  const hasBags = shipments.some(({ bagCode }) => bagCode);
  const hasArrivals = isArriving || shipments.some((one) => one.isMissing || one.arrivedAt);
  const matches = term
    ? shipments.filter((s) => plain([s.number, s.bagCode, s.areaName].join(" ")).includes(term))
    : shipments;
  const waiting = matches.filter((s) => urgencyOf(s) > 0);
  const sorted = (pending ? waiting : matches).toSorted((a, b) => urgencyOf(b) - urgencyOf(a));
  const current = Math.min(page, Math.max(1, Math.ceil(sorted.length / PAGE_SIZE)));
  if (current !== page) setPage(current);
  return (
    <Panel>
      <PanelTitle>قائمة الشحنات</PanelTitle>
      {shipments.length === 0 && (
        <p className="px-5 py-10 text-center text-muted">لم تُحمَّل فيها شحنة بعد.</p>
      )}
      {shipments.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-2 px-4 pb-3">
            <SearchInput
              label="رقم الشحنة أو الكيس أو المنطقة"
              value={text}
              onChange={(value) => {
                setText(value);
                setPage(1);
              }}
            />
            {(pending || shipments.some((s) => urgencyOf(s) > 0)) && (
              <Toggle
                pressed={pending}
                onChange={(value) => {
                  setPending(value);
                  setPage(1);
                }}
              >
                لم تصل {formatNumber(waiting.length)}
              </Toggle>
            )}
            {(pending || text) && (
              <Button
                variant="quiet"
                onClick={() => {
                  setText("");
                  setPending(false);
                  setPage(1);
                }}
              >
                مسح التصفية
              </Button>
            )}
          </div>
          {!sorted.length ? (
            <p role="status" className="p-5">
              لا شحنة تطابق الاختيار.
            </p>
          ) : (
            <Table
              head={[
                "الشحنة",
                ...(hasBags ? ["الكيس"] : []),
                "المنطقة",
                "المبلغ (د.ع)",
                ...(hasArrivals ? ["الوصول"] : []),
              ]}
            >
              {sorted.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE).map((shipment) => (
                <tr key={shipment.number}>
                  <td>
                    <Link
                      prefetch={false}
                      href={`/shipments/${shipment.number}`}
                      className={textLink}
                    >
                      <bdi dir="ltr">{shipment.number}</bdi>
                    </Link>
                  </td>
                  {hasBags && (
                    <td>{shipment.bagCode && <bdi dir="ltr">{shipment.bagCode}</bdi>}</td>
                  )}
                  <td>{shipment.areaName}</td>
                  <td className="tabular-nums">{amountText(shipment.codAmount)}</td>
                  {hasArrivals && (
                    <td>
                      {shipment.isMissing ? (
                        <Badge tone="bad">ناقصة</Badge>
                      ) : isAwaited(shipment) ? (
                        <Badge tone="warn">لم تصل بعد</Badge>
                      ) : (
                        shipment.arrivedAt && formatMoment(shipment.arrivedAt)
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </Table>
          )}
          <Pages page={current} size={PAGE_SIZE} total={sorted.length} onChange={setPage} />
        </>
      )}
    </Panel>
  );
}
