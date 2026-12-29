"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { CircleHelp, RefreshCw } from "lucide-react";
import { Popover } from "radix-ui";
import { useState } from "react";
import type { FirstDay } from "@/features/help/first-day";
import type { ScreenHelp } from "@/features/help/screens";
import type { Summary } from "@/features/help/summary";
import { formatTime } from "@/lib/format";
import { useIsRefreshing, useUpdatedAt } from "@/lib/freshness";
import { useShortcut } from "@/lib/shortcuts";
import { FirstDayTool } from "./first-day-tool";
import { SHEET, TOOL } from "./screen-tools-style";

interface Tools {
  help: ScreenHelp | Summary | undefined;
  /** في رئيسية عمله وحدها */
  firstDay?: FirstDay | undefined;
  /** ما يعمل من لوحة المفاتيح في هذا الموقع */
  shortcuts: readonly { keys: readonly string[]; does: string }[];
}

/** تحت اسم كل شاشة: ما هي، ومن أي وقت أرقامها. للوحة الموظفين وبوابة التاجر */
export const ScreenTools = (tools: Tools) => (
  <>
    <Explained {...tools} />
    {tools.firstDay && <FirstDayTool steps={tools.firstDay} />}
    <Freshness />
  </>
);

/** ثلاثة أسطر ومثال، ثم الاختصارات لمن أمامه لوحة مفاتيح */
function Explained({ help, shortcuts }: Tools) {
  const [open, setOpen] = useState(false);
  useShortcut(["?", "؟"], () => setOpen(true));
  if (!help) return null;
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className={TOOL}>
        <CircleHelp aria-hidden className="size-4.5" />
        <span>
          شرح<span className="max-sm:sr-only"> الشاشة</span>
        </span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label="شرح الشاشة"
          align="start"
          sideOffset={6}
          collisionPadding={12}
          className={SHEET}
        >
          {"lines" in help ? (
            <Explanation help={help} />
          ) : (
            <StaffExplanation key={help.path} summary={help} />
          )}
          <dl
            aria-label="اختصارات لوحة المفاتيح"
            className="mt-4 grid gap-2 border-t border-line pt-4 text-xs pointer-coarse:hidden"
          >
            {shortcuts.map(({ keys, does }) => (
              <div key={does} className="flex items-center justify-between gap-4">
                <dd className="order-1 text-muted">{does}</dd>
                <dt dir="ltr" className="order-2 flex gap-1">
                  {keys.map((key) => (
                    <Key key={key}>{key}</Key>
                  ))}
                </dt>
              </div>
            ))}
          </dl>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

const Key = ({ children }: { children: string }) => (
  <kbd className="min-w-6 rounded-sm border border-control-line px-1.5 text-center font-sans">
    {children}
  </kbd>
);

/** وقت أقدم رقم في الشاشة. الضغط يحدّثها كلها */
function Freshness() {
  const client = useQueryClient();
  const at = useUpdatedAt();
  const isRefreshing = useIsRefreshing();
  if (at === 0) return null;
  return (
    <button
      type="button"
      onClick={() => client.refetchQueries({ type: "active" })}
      title="اضغط لتحدّث الأرقام الآن"
      className={clsx(TOOL, "tabular-nums")}
    >
      <RefreshCw
        aria-hidden
        className={clsx("size-4", isRefreshing && "animate-spin motion-reduce:animate-none")}
      />
      <span className="sr-only">آخر تحديث </span>
      {formatTime(at)}
    </button>
  );
}

function StaffExplanation({ summary }: { summary: Summary }) {
  const { data, isError, refetch } = useQuery({
    queryKey: ["staff-help", summary.path],
    queryFn: async () => (await import("@/features/help/screens")).explanation(summary.path),
    staleTime: Infinity,
    retry: false,
    networkMode: "always",
  });
  if (data) return <Explanation help={data} />;
  return (
    <div role="status">
      <p className="font-semibold">{summary.about}</p>
      {isError ? (
        <button type="button" className="mt-3 text-link underline" onClick={() => void refetch()}>
          تعذّر تحميل الشرح، أعد المحاولة
        </button>
      ) : (
        <p className="mt-3 text-muted">جارٍ تحميل التفاصيل…</p>
      )}
    </div>
  );
}
function Explanation({ help }: { help: ScreenHelp }) {
  return (
    <>
      <ul className="flex flex-col gap-2.5">
        {help.lines.map((line, index) => (
          <li key={line} className="flex gap-3">
            <span aria-hidden className="mt-2 size-2 shrink-0 rotate-45 rounded-[1px] bg-link" />
            <span className={clsx(index === 0 && "font-semibold")}>{line}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 rounded-field bg-gold-wash px-3.5 py-2.5">
        <b className="text-gold-text">مثال: </b>
        {help.example}
      </p>
    </>
  );
}
