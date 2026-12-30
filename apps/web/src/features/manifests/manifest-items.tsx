"use client";

import {
  can,
  MANIFEST_ENDING_LABELS,
  type ManifestFile,
  placeKey,
  STILL_WITH_HIM,
} from "@dahab/shared";
import Link from "next/link";
import { useState } from "react";
import { Button, Pages, Panel, SearchInput, Table, Toggle, textLink } from "@/components/ui";
import { amountText, formatMoment, formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";

const PAGE_SIZE = 50;
const plain = (value: string) => placeKey(value.toLowerCase().replace(/[ـً-ٰٟ]/g, ""));

type Item = ManifestFile["items"][number];
const PARTS = {
  left: { label: STILL_WITH_HIM, has: ({ ending }: Item) => ending === null },
  delivered: { label: "سُلّمت", has: ({ ending }: Item) => ending === "delivered" },
  returned: { label: "رجعت", has: ({ ending }: Item) => ending === "returned" },
  gone: {
    label: "نُقلت أو فُقدت",
    has: ({ ending }: Item) => ending === "moved" || ending === "lost",
  },
} as const;
type Part = keyof typeof PARTS;

/** شحنات الكشف كما خرجت، وكل عدد يعرض ما عدّه */
export function ManifestItems({ manifest }: { manifest: ManifestFile }) {
  const [part, setPart] = useState<Part>();
  const [page, setPage] = useState(1);
  const read = can(useMe(), "shipments.read");
  const [text, setText] = useState("");
  const term = plain(text);
  const matches = term
    ? manifest.items.filter((item) =>
        plain(
          [
            item.number,
            item.phone,
            item.merchantName,
            item.recipientName,
            item.areaName,
            item.address,
          ].join(" "),
        ).includes(term),
      )
    : manifest.items;
  const items = part ? matches.filter(PARTS[part].has) : matches;
  const current = Math.min(page, Math.max(1, Math.ceil(items.length / PAGE_SIZE)));
  if (current !== page) setPage(current);
  const search = (q: string) => {
    setText(q);
    setPage(1);
  };
  const show = (next: Part | undefined) => {
    setPart(next);
    setPage(1);
  };
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SearchInput
          label="بحث داخل الكشف بالرقم أو الاسم أو العنوان"
          value={text}
          onChange={search}
        />
        <p role="status" className="text-sm text-muted">
          الشحنات المعروضة {formatNumber(items.length)} · القطع{" "}
          {formatNumber(items.reduce((n, item) => n + item.pieces, 0))}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Toggle pressed={!part} onChange={() => show(undefined)}>
          كلها {formatNumber(matches.length)}
        </Toggle>
        {(Object.keys(PARTS) as Part[])
          .filter((code) => manifest[code] > 0 || part === code)
          .map((code) => (
            <Toggle key={code} pressed={code === part} onChange={() => show(code)}>
              {PARTS[code].label} {formatNumber(matches.filter(PARTS[code].has).length)}
            </Toggle>
          ))}
        {(text || part) && (
          <Button
            variant="quiet"
            onClick={() => {
              search("");
              show(undefined);
            }}
          >
            مسح التصفية
          </Button>
        )}
      </div>
      {(term || part) && (
        <p className="text-sm text-muted">التصفية للعرض فقط. التنزيل يشمل الكشف كاملاً.</p>
      )}
      <Panel>
        {!items.length ? (
          <p role="status" className="p-5">
            لا شحنات تطابق الاختيار.
          </p>
        ) : (
          <Table head={["الشحنة", "المتجر", "الزبون", "العنوان", "المبلغ (د.ع)", "انتهت"]}>
            {items.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE).map((item) => (
              <tr key={item.number}>
                <td>
                  {read ? (
                    <Link prefetch={false} href={`/shipments/${item.number}`} className={textLink}>
                      <bdi dir="ltr">{item.number}</bdi>
                    </Link>
                  ) : (
                    <bdi dir="ltr">{item.number}</bdi>
                  )}
                  {item.pieces > 1 && (
                    <span className="block text-xs text-muted">
                      القطع {formatNumber(item.pieces)}
                    </span>
                  )}
                </td>
                <td className="wrap-anywhere">{item.merchantName}</td>
                <td>
                  {item.recipientName}
                  <span className="block text-xs text-muted">
                    <bdi dir="ltr">{item.phone}</bdi>
                  </span>
                </td>
                <td>
                  {item.areaName}
                  <span className="block wrap-anywhere text-xs text-muted">{item.address}</span>
                </td>
                <td className="tabular-nums">{amountText(item.codAmount)}</td>
                <td>
                  {item.ending ? MANIFEST_ENDING_LABELS[item.ending] : <b>{STILL_WITH_HIM}</b>}
                  {item.endedAt && (
                    <span className="block text-xs text-muted">{formatMoment(item.endedAt)}</span>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
        <Pages page={current} size={PAGE_SIZE} total={items.length} onChange={setPage} />
      </Panel>
    </>
  );
}
