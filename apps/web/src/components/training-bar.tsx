"use client";

import type { TrainingMessage } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api";
import { formatMoment } from "@/lib/format";
import { Dialog, ListState } from "./ui";

/**
 * فوق كل صفحة في نسخة التدريب، حتى لا يظنها أحد النظام الحقيقي. وفيه ما كان سيصل الهواتف.
 * السيرفر هو من يقول إنه تدريب: إعداد في الواجهة قد يخالفه، فيُكتب «وهمي» فوق نقد حقيقي.
 */
export function TrainingBar() {
  const server = useQuery({
    queryKey: ["server-kind"],
    queryFn: () => api<{ isTraining: boolean }>("/health"),
    staleTime: Number.POSITIVE_INFINITY,
    retry: true,
  });
  const [isOpen, setIsOpen] = useState(false);
  if (!server.data?.isTraining) return null;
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
        {messages.data?.map(({ to, text, at }) => (
          <li key={`${at}${to}`} className="py-3">
            <p className="break-words">{text}</p>
            <p className="mt-1 text-sm text-muted">
              <bdi>{to}</bdi>، {formatMoment(at)}
            </p>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
