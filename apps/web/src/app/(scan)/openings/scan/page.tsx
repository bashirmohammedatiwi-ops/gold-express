"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Keyboard } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button, ButtonLink, Dialog, FormActions, ListState, TextField } from "@/components/ui";
import { useOpeningScanner } from "@/features/openings/use-opening-scanner";
import { ResultText, surfaceOf } from "@/features/scan/scan-result";
import { ScannerInput } from "@/features/scan/scanner-input";
import { LabelsLink } from "@/features/shipments/labels-link";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { openingPeopleQuery, openingsQuery } from "@/lib/opening-queries";
import { useMe } from "@/lib/queries";

const BACK = "/openings";

/** مسح ليلة النقل: ما في المخزن، أو ما بقي مع مندوب بعينه */
export default function OpeningScanPage() {
  const { branchId } = useMe();
  const courierId = useSearchParams().get("courierId");
  const openings = useQuery(openingsQuery);
  const openingId = openings.data?.find(
    ({ status }) => status === "draft" || status === "signed",
  )?.id;
  const people = useQuery({ ...openingPeopleQuery(openingId ?? 0), enabled: !!openingId }).data;
  const courier = people?.find(({ id }) => id === courierId);
  if (branchId === null || !openingId || (courierId && !courier)) {
    return (
      <main className="grid min-h-dvh place-content-center gap-4 text-center">
        <ListState query={openings} empty emptyText="لا يوجد نقل مفتوح لهذا الفرع." />
        <ButtonLink href={BACK}>رجوع</ButtonLink>
      </main>
    );
  }
  return (
    <Scanning
      branchId={branchId}
      courierId={courierId}
      place={courier ? `بقيت مع ${courier.name}` : "في المخزن"}
    />
  );
}

function Scanning({
  place,
  ...where
}: {
  branchId: number;
  courierId: string | null;
  place: string;
}) {
  const router = useRouter();
  const client = useQueryClient();
  const { last, count, scan, toPrint, printed } = useOpeningScanner(where);
  const [typing, setTyping] = useState(false);
  const leave = () => {
    client.invalidateQueries();
    router.replace(BACK);
  };
  return (
    <main className={clsx("flex h-dvh flex-col on-blue", surfaceOf(last))}>
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <h1 className="text-xl">
          مسح النقل<span className="font-normal">، {place}</span>
        </h1>
        <Button variant="secondary" onClick={leave}>
          إنهاء
        </Button>
      </header>
      <div
        role="status"
        className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center"
      >
        <ResultText last={last} />
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-4 px-5 py-5">
        <Button variant="quiet" onClick={() => setTyping(true)}>
          <Keyboard aria-hidden className="size-5" />
          اكتب الرقم
        </Button>
        <p className="figure text-4xl">{formatNumber(count)}</p>
        {toPrint.length > 0 ? (
          <LabelsLink numbers={toPrint} source="opening-labels" variant="gold" onOpen={printed}>
            {`اطبع ملصقاتها (${toPrint.length})`}
          </LabelsLink>
        ) : (
          <span className="w-24" />
        )}
      </footer>
      <ScannerInput paused={typing} onScan={scan} onTyped={scan} />
      {typing && (
        <Dialog
          title="كتابة الرقم"
          description="الرقم القديم كما هو على الملصق"
          onClose={() => setTyping(false)}
        >
          <form
            onSubmit={(event) => {
              scan(formObject(event).code ?? "");
              setTyping(false);
            }}
            className="grid gap-4"
          >
            <TextField
              label="رقم الشحنة"
              name="code"
              dir="ltr"
              autoFocus
              required
              autoComplete="off"
            />
            <FormActions
              save={{ error: null, isPending: false }}
              label="سجّلها"
              onCancel={() => setTyping(false)}
            />
          </form>
        </Dialog>
      )}
    </main>
  );
}
