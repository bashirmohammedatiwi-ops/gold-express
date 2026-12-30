"use client";

import type { User } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react";
import { useState } from "react";
import { Dialog, ListState, LoadMore, SearchInput } from "@/components/ui";
import { RequestError } from "@/lib/api";
import { useSearchText } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import { usersQuery } from "@/lib/queries";
import { CoverForm } from "./cover-form";
import { useGivesCovers } from "./cover-queries";

export function CoverDialog({ user, onClose }: { user?: User; onClose: () => void }) {
  const [person, setPerson] = useState<User>();
  const current = user ?? person;
  const allowed = useGivesCovers();
  if (!allowed || (current && (!current.isActive || !current.manageable)))
    return (
      <Dialog title="التغطية المؤقتة" onClose={onClose}>
        <p>لا يمكنك إعطاء هذه التغطية الآن.</p>
      </Dialog>
    );
  if (!current) return <PersonDialog onPick={setPerson} onClose={onClose} />;
  return <CoverForm person={current} onClose={onClose} />;
}

function PersonDialog({ onPick, onClose }: { onPick: (user: User) => void; onClose: () => void }) {
  const search = useSearchText();
  const typing = search.text.trim() !== search.settled;
  const query = useInfiniteQuery({
    ...usersQuery({ q: search.settled, coverEligible: "true" }),
    enabled: !typing,
  });
  const denied = query.error instanceof RequestError && [401, 403].includes(query.error.status);
  const people =
    typing || denied
      ? []
      : (query.data?.pages
          .flatMap((page) => page.items)
          .filter((p) => p.manageable && p.isActive) ?? []);
  return (
    <Dialog
      title="من يغطي؟"
      description="الموظفون الفعّالون الذين تديرهم، باستثناء من يتولّون التوصيل."
      onClose={onClose}
    >
      <div className="sticky -top-1 z-10 border-b border-line bg-panel pt-2 pb-3 [&>div]:w-full">
        <SearchInput label="الاسم أو رقم الموبايل" value={search.text} onChange={search.setText} />
        <p role="status" className="mt-3 text-sm text-muted">
          {typing || query.isPending
            ? "جارٍ البحث…"
            : query.isSuccess &&
              `المعروض ${formatNumber(people.length)}${query.hasNextPage ? " · تتوفر نتائج أخرى" : ""}`}
        </p>
      </div>
      <ul className="mt-2 divide-y divide-line">
        {people.map((one) => (
          <li key={one.id}>
            <button
              type="button"
              onClick={() => onPick(one)}
              className="flex w-full scroll-mt-28 items-center gap-2 rounded-control px-2 py-3 text-start hover:bg-brand-tint focus-visible:bg-brand-tint"
            >
              <span className="grid min-w-0 flex-1 gap-1 wrap-anywhere">
                <b className="font-semibold">{one.fullName}</b>
                <span className="text-sm text-muted">
                  {[
                    one.roleLabel,
                    one.branchName ?? one.regionName ?? "الشركة كلها",
                    one.stationName,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              <bdi dir="ltr" className="text-xs text-muted tabular-nums">
                {one.phone}
              </bdi>
              <ChevronLeft aria-hidden className="size-4 shrink-0 text-link" />
            </button>
          </li>
        ))}
      </ul>
      {!typing && (
        <>
          <ListState
            query={query}
            empty={people.length === 0 && !query.hasNextPage}
            emptyText="لا يوجد موظف مؤهل لهذه التغطية ضمن نتائج البحث."
          />
          {!denied && <LoadMore query={query} />}
        </>
      )}
    </Dialog>
  );
}
