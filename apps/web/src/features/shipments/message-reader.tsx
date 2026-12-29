"use client";

import { type CustomerMessage, readCustomerMessage } from "@dahab/shared";
import { ClipboardPaste } from "lucide-react";
import { useState } from "react";
import { Button, TextArea } from "@/components/ui";

/** رسالة الزبون كما وصلت، تُرتب في الحقول بقواعد ثابتة. لا تُحفظ ولا تُرسل إلى مكان */
export function MessageReader({
  areas,
  onRead,
}: {
  /** undefined حتى تصل، فلا تُقرأ الرسالة بلا أسماء المناطق */
  areas: Parameters<typeof readCustomerMessage>[1] | undefined;
  onRead: (read: CustomerMessage) => void;
}) {
  const [message, setMessage] = useState("");
  return (
    <div className="flex flex-col items-start gap-3 *:first:w-full sm:flex-row sm:items-end sm:*:first:flex-1">
      <TextArea
        label="الصق رسالة الزبون (اختياري)"
        rows={2}
        value={message}
        onChange={(event) => setMessage(event.target.value)}
      />
      <Button
        variant="secondary"
        disabled={message.trim() === "" || !areas}
        onClick={() => areas && onRead(readCustomerMessage(message, areas))}
      >
        <ClipboardPaste aria-hidden className="size-5" />
        رتّبها في الحقول
      </Button>
    </div>
  );
}
