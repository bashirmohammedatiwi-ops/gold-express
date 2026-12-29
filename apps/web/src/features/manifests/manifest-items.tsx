"use client";

import { MANIFEST_ENDING_LABELS, type ManifestFile, STILL_WITH_HIM } from "@dahab/shared";
import Link from "next/link";
import { useState } from "react";
import { Pages, Panel, Table, Toggle, textLink } from "@/components/ui";
import { amountText, formatMoment, formatNumber } from "@/lib/format";

const PAGE_SIZE = 50;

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
  const items = part ? manifest.items.filter(PARTS[part].has) : manifest.items;
  const show = (next: Part | undefined) => {
    setPart(next);
    setPage(1);
  };
  return (
    <>
      <div className="flex flex-wrap gap-2.5">
        <Toggle pressed={!part} onChange={() => show(undefined)}>
          كلها {formatNumber(manifest.count)}
        </Toggle>
        {(Object.keys(PARTS) as Part[])
          .filter((code) => manifest[code] > 0)
          .map((code) => (
            <Toggle key={code} pressed={code === part} onChange={() => show(code)}>
              {PARTS[code].label} {formatNumber(manifest[code])}
            </Toggle>
          ))}
      </div>
      <Panel>
        <Table head={["الشحنة", "المتجر", "الزبون", "العنوان", "المبلغ (د.ع)", "انتهت"]}>
          {items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((item) => (
            <tr key={item.number}>
              <td>
                <Link href={`/shipments/${item.number}`} className={textLink}>
                  <bdi dir="ltr">{item.number}</bdi>
                </Link>
              </td>
              <td>{item.merchantName}</td>
              <td>
                {item.recipientName}
                <span className="block text-xs text-muted">
                  <bdi dir="ltr">{item.phone}</bdi>
                </span>
              </td>
              <td>
                {item.areaName}
                <span className="block text-xs text-muted">{item.address}</span>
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
        <Pages page={page} size={PAGE_SIZE} total={items.length} onChange={setPage} />
      </Panel>
    </>
  );
}
