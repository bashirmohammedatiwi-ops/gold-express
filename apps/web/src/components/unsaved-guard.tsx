"use client";

import { useRouter } from "next/navigation";
import { type ComponentProps, useEffect, useState } from "react";
import { forgetUnsaved, hasUnsaved, useUnsaved } from "@/lib/unsaved";
import { Button, Dialog } from "./ui";

/** نموذج صفحة كاملة: ما كُتب فيه لا يضيع بضغطة على القائمة أو بإغلاق الصفحة */
export function GuardedForm(props: ComponentProps<"form">) {
  const { mark } = useUnsaved();
  return <form {...props} onInput={mark} />;
}

const leavesHere = (link: HTMLAnchorElement, { metaKey, ctrlKey, shiftKey }: MouseEvent) =>
  link.origin === location.origin &&
  link.pathname !== location.pathname &&
  !(link.target || link.hasAttribute("download") || metaKey || ctrlKey || shiftKey);

/** مرة واحدة في اللوحة. يوقف الرابط ويسأل، إذا كان في الشاشة ما لم يُحفظ */
export function UnsavedGuard() {
  const router = useRouter();
  const [leavingTo, setLeavingTo] = useState<string>();
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element && event.target.closest("a");
      if (!link || !hasUnsaved() || !leavesHere(link, event)) return;
      event.preventDefault();
      event.stopPropagation();
      setLeavingTo(link.pathname + link.search);
    };
    // نص السؤال من المتصفح نفسه، ولا يقبل غيره
    const onClose = (event: BeforeUnloadEvent) => hasUnsaved() && event.preventDefault();
    window.addEventListener("click", onClick, { capture: true });
    window.addEventListener("beforeunload", onClose);
    return () => {
      window.removeEventListener("click", onClick, { capture: true });
      window.removeEventListener("beforeunload", onClose);
    };
  }, []);
  if (leavingTo === undefined) return null;
  const stay = () => setLeavingTo(undefined);
  return (
    <Dialog
      title="لم تحفظ ما كتبته"
      description="إذا خرجت الآن ضاع، وتكتبه من جديد."
      onClose={stay}
    >
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          variant="danger"
          onClick={() => {
            forgetUnsaved();
            stay();
            router.push(leavingTo);
          }}
        >
          اخرج بلا حفظ
        </Button>
        <Button onClick={stay}>أكمل الكتابة</Button>
      </div>
    </Dialog>
  );
}
