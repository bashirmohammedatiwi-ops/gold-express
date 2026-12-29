"use client";

import type { Merchant } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { Picked } from "@/components/picked";
import { Button, TextField } from "@/components/ui";
import { useSearchText } from "@/lib/filters";
import { merchantsQuery } from "@/lib/queries";

const ON_PHONE = 4;

/** يبحث عن تاجر فعال ويختاره. Enter يختار أول نتيجة */
export function MerchantPicker({
  value,
  onChange,
  error,
  autoFocus = false,
}: {
  value: Merchant | undefined;
  onChange: (merchant: Merchant | undefined) => void;
  error?: string | undefined;
  /** أول ما يُكتب في الشاشة */
  autoFocus?: boolean;
}) {
  const search = useSearchText();
  const query = useInfiniteQuery({
    ...merchantsQuery({ q: search.settled, status: "active" }),
    enabled: !value,
  });
  if (value) {
    return (
      <Picked
        name={value.name}
        detail={`يُستلم منه في ${value.branchName}`}
        onChange={() => onChange(undefined)}
      />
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
        autoFocus={autoFocus}
      />
      <ul className="flex flex-wrap gap-2">
        {/* سطران على الهاتف، فلا يبعد الحقل التالي */}
        {found.map((merchant, index) => (
          <li key={merchant.id} className={clsx(index >= ON_PHONE && "max-sm:hidden")}>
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
