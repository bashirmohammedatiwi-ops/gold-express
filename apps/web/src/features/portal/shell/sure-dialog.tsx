"use client";

import type { ReactNode } from "react";
import { Button, Dialog, FormError } from "@/components/ui";
import { useSave } from "@/lib/queries";
import { send } from "../api";

/** سؤال قبل ما لا يُرجع عنه. الزر الأحمر يقول ما سيحدث، والتراجع قبله */
export function SureDialog<Answer = unknown>({
  path,
  title,
  description,
  action,
  children,
  onDone,
  onClose,
}: {
  /** ما يُرسل إليه بعد «نعم» */
  path: string;
  title: string;
  description: string;
  action: string;
  children?: ReactNode;
  /** جواب السيرفر. بدونه تُغلق النافذة فقط */
  onDone?: (answer: Answer) => void;
  onClose: () => void;
}) {
  const save = useSave(() => send<Answer>(path));
  return (
    <Dialog title={title} description={description} onClose={onClose}>
      <div className="grid gap-4">
        {children}
        <FormError error={save.error} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            لا
          </Button>
          <Button
            variant="danger"
            busy={save.isPending}
            onClick={() => save.mutate(undefined, { onSuccess: onDone ?? onClose })}
          >
            نعم، {action}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
