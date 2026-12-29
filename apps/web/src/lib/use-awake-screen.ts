import { useEffect } from "react";

/** شاشة معلقة لا يلمسها أحد: لا تنطفئ ما دامت مفتوحة. متصفح لا يدعمها يبقى كما هو */
export function useAwakeScreen(): void {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    const keep = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock?.request("screen").then(
        (taken) => {
          lock = taken;
        },
        // بطارية ضعيفة أو منع من الجهاز
        () => undefined,
      );
    };
    keep();
    // القفل يسقط كلما غابت الصفحة
    document.addEventListener("visibilitychange", keep);
    return () => {
      document.removeEventListener("visibilitychange", keep);
      lock?.release();
    };
  }, []);
}
