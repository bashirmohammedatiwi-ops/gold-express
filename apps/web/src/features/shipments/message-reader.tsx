"use client";

import { type CustomerMessage, readCustomerMessage } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { ClipboardPaste } from "lucide-react";
import { useState } from "react";
import { Button, TextArea } from "@/components/ui";
import { areasQuery } from "@/lib/queries";

/** رسالة الزبون كما وصلت، تُرتب في الحقول بقواعد ثابتة. لا تُحفظ ولا تُرسل إلى مكان */
export function MessageReader({ onRead }: { onRead: (read: CustomerMessage) => void }) {
  const areas = useQuery(areasQuery).data;
  const [message, setMessage] = useState("");
  return (
    <div className="flex flex-col items-start gap-3 *:first:w-full">
      <TextArea
        label="الصق رسالة الزبون (اختياري)"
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
