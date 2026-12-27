"use client";

import { counted } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { ButtonLink, IconTile, Panel } from "@/components/ui";
import { changesQuery } from "@/lib/work-queries";

/** فوق عمل المخزن: ما لا يخرج قبل أن يؤكده */
export function WaitingChanges({ branchId }: { branchId: number }) {
  const page = useInfiniteQuery(changesQuery({ view: "waiting", branchId })).data?.pages[0];
  const mine = page?.items.filter(({ mayAnswer }) => mayAnswer === "self") ?? [];
  const [first] = mine;
  if (!first) return null;
  return (
    <Panel waiting>
      <div className="flex flex-wrap items-center gap-4 p-5">
        <IconTile icon={Pencil} tone="warn" />
        <p className="min-w-0 flex-1 text-lg font-semibold">
          {mine.length === 1
            ? `تغيير في الشحنة ${first.number} ينتظر تأكيدك`
            : `${counted(mine.length, "change")} بانتظار تأكيدك قبل الخروج`}
        </p>
        <ButtonLink href="/changes" variant="secondary">
          افتحها
        </ButtonLink>
      </div>
    </Panel>
  );
}
