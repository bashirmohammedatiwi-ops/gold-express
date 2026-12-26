"use client";

import type { TrainingMessage } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api";
import { formatMoment } from "@/lib/format";
import { Dialog, ListState } from "./ui";

/** فوق كل صفحة في نسخة التدريب، حتى لا يظنها أحد النظام الحقيقي. وفيه ما كان سيصل الهواتف */
export function TrainingBar() {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <aside
      aria-label="نسخة تدريب"
      className="flex items-center justify-between gap-4 bg-gold px-4 py-1.5 text-sm font-semibold text-[#12163a] lg:px-7"
    >
      <span>تدريب. كل ما هنا وهمي</span>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="-my-1.5 min-h-11 underline underline-offset-4"
      >
        رسائل الهواتف
      </button>
      {isOpen && <Messages onClose={() => setIsOpen(false)} />}
    </aside>
  );
}

function Messages({ onClose }: { onClose: () => void }) {
  const messages = useQuery({
    queryKey: ["training-messages"],
    queryFn: () => api<TrainingMessage[]>("/training/messages"),
    refetchInterval: 3000,
  });
  return (
    <Dialog
      title="رسائل الهواتف"
      description="لا تُرسل في التدريب، وتظهر هنا بدل ذلك."
      onClose={onClose}
    >
      <ListState query={messages} empty={messages.data?.length === 0} emptyText="لا رسائل بعد" />
      <ul className="divide-y divide-line">
        {messages.data?.map(({ phone, text, at }) => (
          <li key={`${at}${phone}`} className="py-3">
            <p>{text}</p>
            <p className="mt-1 text-sm text-muted">
              <bdi>{phone}</bdi>، {formatMoment(at)}
            </p>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
