"use client";

import type { Merchant } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Button, TextField } from "@/components/ui";
import { useSearchText } from "@/lib/filters";
import { merchantsQuery } from "@/lib/queries";

/** يبحث عن تاجر فعال ويختاره. Enter يختار أول نتيجة */
export function MerchantPicker({
  value,
  onChange,
  error,
}: {
  value: Merchant | undefined;
  onChange: (merchant: Merchant | undefined) => void;
  error?: string | undefined;
}) {
  const search = useSearchText();
  const query = useInfiniteQuery({
    ...merchantsQuery({ q: search.settled, status: "active" }),
    enabled: !value,
  });
  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-control bg-brand-tint px-4 py-2.5">
        <p>
          <span className="font-semibold">{value.name}</span>
          <span className="block text-xs text-muted">يُستلم منه في {value.branchName}</span>
        </p>
        <Button variant="quiet" onClick={() => onChange(undefined)}>
          تغيير
        </Button>
      </div>
    );
  }
  const found = query.data?.pages[0]?.items.slice(0, 6) ?? [];
  return (
    <div className="flex flex-col gap-2">
      <TextField
        label="التاجر"
        type="search"
        value={search.text}
        onChange={(event) => search.setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          if (found[0]) onChange(found[0]);
        }}
        placeholder="اكتب اسم التاجر أو هاتفه"
        error={error}
      />
      <ul className="flex flex-wrap gap-2">
        {found.map((merchant) => (
          <li key={merchant.id}>
            <Button variant="secondary" onClick={() => onChange(merchant)}>
              {merchant.name}
            </Button>
          </li>
        ))}
        {query.data && found.length === 0 && (
          <li className="text-xs text-muted">لا يوجد تاجر فعال بهذا البحث.</li>
        )}
      </ul>
    </div>
  );
}
