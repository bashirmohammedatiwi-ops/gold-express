"use client";

import { SlidersHorizontal } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button, Dialog } from "./ui";

/** فلاتر لا تُغيَّر كل مرة، خلف زر واحد يقول ما اختير منها. الاختيار يعمل فوراً */
export function FiltersButton({
  title,
  chosen,
  empty,
  children,
}: {
  title: string;
  /** ما اختير، بلا ما بقي على حاله */
  chosen: (string | null | undefined | false)[];
  empty: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="secondary"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="min-w-0"
      >
        <SlidersHorizontal aria-hidden className="size-4.5" />
        <span className="truncate">{chosen.filter(Boolean).join("، ") || empty}</span>
      </Button>
      {open && (
        <Dialog title={title} onClose={() => setOpen(false)}>
          <div className="grid gap-4">
            {children}
            <Button size="main" onClick={() => setOpen(false)}>
              اعرض
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
