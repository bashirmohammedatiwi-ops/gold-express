"use client";

import type { MerchantCardAction } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { Badge, Button, Lines, Panel, PanelTitle } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { merchantCardQuery, modulesQuery } from "@/lib/queries";

const ASKS: Record<MerchantCardAction, { title: string; description: string; action: string }> = {
  stop: {
    title: "إيقاف بطاقة الزبون عنه",
    description: "لا تظهر له درجة ولا عنوان، حتى لزبائنه هو. وإنشاء الشحنات يستمر كما هو.",
    action: "أوقفها عنه",
  },
  restart: {
    title: "إعادة بطاقة الزبون له",
    description: "تعود بحدودها المعتادة.",
    action: "أعدها له",
  },
  reopen: {
    title: "فتح عناوين زبائن غيره له",
    description: "انظر أولاً لماذا لم تصلنا شحناتها. ما كُشف له قبل الآن لا يُحسب بعدها.",
    action: "افتحها له",
  },
};

/** تظهر للإدارة ما دام القسم يعمل */
export function MerchantCardPanel({ merchantId }: { merchantId: number }) {
  const { data: modules = [] } = useQuery(modulesQuery);
  const isOn = modules.some(({ name, isOn }) => name === "customers" && isOn);
  const { data: card } = useQuery({ ...merchantCardQuery(merchantId), enabled: isOn });
  const [asked, setAsked] = useState<MerchantCardAction>();
  if (!isOn || !card) return null;
  const { isStopped, isPaused, searches, revealed } = card;
  return (
    <Panel>
      <PanelTitle
        aside={
          isStopped ? (
            <Badge tone="bad">متوقفة عنه</Badge>
          ) : isPaused ? (
            <Badge tone="warn">وصل حد العناوين</Badge>
          ) : (
            <Badge tone="good">تعمل</Badge>
          )
        }
      >
        بطاقة الزبون
      </PanelTitle>
      <div className="grid gap-4 px-5 pb-5">
        <Lines
          items={[
            ["بحث في 30 يوماً", formatNumber(searches)],
            ["ظهر له عنوان زبون غيره", formatNumber(revealed)],
          ]}
        />
        <div className="flex flex-wrap gap-2.5">
          {isPaused && !isStopped && (
            <Button variant="secondary" onClick={() => setAsked("reopen")}>
              افتح له العناوين
            </Button>
          )}
          <Button
            variant={isStopped ? "secondary" : "danger"}
            onClick={() => setAsked(isStopped ? "restart" : "stop")}
          >
            {isStopped ? "أعدها له" : "أوقفها عنه"}
          </Button>
        </div>
      </div>
      {asked && (
        <NoteDialog
          path={`/merchants/${merchantId}/customer-card`}
          body={{ action: asked }}
          label="لماذا؟"
          {...ASKS[asked]}
          onClose={() => setAsked(undefined)}
        />
      )}
    </Panel>
  );
}
