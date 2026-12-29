"use client";

import { useEffect, useState } from "react";
import { forgetUnsaved, hasUnsaved, watchWriting } from "@/lib/unsaved";
import { Button, Dialog } from "./ui";

/** ما يأخذ من ضغطه إلى غير ما أمامه: رابط شاشة أخرى، أو سطر يُفتح بجانب القائمة */
function leaves(opener: Element, { metaKey, ctrlKey, shiftKey }: MouseEvent): boolean {
  if (opener.hasAttribute("aria-current")) return false;
  if (opener.hasAttribute("data-opens")) return true;
  if (!(opener instanceof HTMLAnchorElement) || opener.target || opener.download) return false;
  // رابط إلى موقع آخر يوقفه سؤال المتصفح نفسه
  const isElsewhere = opener.origin === location.origin && opener.pathname !== location.pathname;
  return isElsewhere && !(metaKey || ctrlKey || shiftKey);
}

/** مرة واحدة في اللوحة. من كتب ولم يحفظ ثم ضغط ما يخرجه يُسأل أولاً */
export function UnsavedGuard() {
  /** ما يكمل خروجه إذا أراده */
  const [leave, setLeave] = useState<() => void>();
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const opener =
        event.target instanceof Element && event.target.closest<HTMLElement>("a, [data-opens]");
      if (!opener || !hasUnsaved() || !leaves(opener, event)) return;
      event.preventDefault();
      event.stopPropagation();
      setLeave(() => () => opener.click());
    };
    // زر الرجوع في المتصفح والهاتف
    const onBack = (event: NavigateEvent) => {
      const { destination, navigationType, cancelable } = event;
      if (navigationType !== "traverse" || !cancelable || !hasUnsaved()) return;
      if (new URL(destination.url).pathname === location.pathname) return;
      event.preventDefault();
      setLeave(() => () => navigation.traverseTo(destination.key));
    };
    // نص السؤال من المتصفح نفسه، ولا يقبل غيره
    const onClose = (event: BeforeUnloadEvent) => hasUnsaved() && event.preventDefault();
    // متصفح قديم بلا navigation: يبقى سؤال الروابط وإغلاق الصفحة
    const history = "navigation" in window ? navigation : undefined;
    const stopWatching = watchWriting();
    window.addEventListener("click", onClick, { capture: true });
    window.addEventListener("beforeunload", onClose);
    history?.addEventListener("navigate", onBack);
    return () => {
      stopWatching();
      window.removeEventListener("click", onClick, { capture: true });
      window.removeEventListener("beforeunload", onClose);
      history?.removeEventListener("navigate", onBack);
      forgetUnsaved();
    };
  }, []);
  if (!leave) return null;
  const stay = () => setLeave(undefined);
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
            leave();
          }}
        >
          اخرج بلا حفظ
        </Button>
        <Button autoFocus onClick={stay}>
          أكمل الكتابة
        </Button>
      </div>
    </Dialog>
  );
}
