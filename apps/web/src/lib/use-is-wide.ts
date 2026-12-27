import { useSyncExternalStore } from "react";

const WIDE = "(width >= 64rem)";

/** شاشة حاسوب: قائمة وبجانبها تفاصيل. مثل lg: في CSS، لما يختلف بناؤه لا شكله */
export const useIsWide = (): boolean =>
  useSyncExternalStore(
    (notify) => {
      const screen = matchMedia(WIDE);
      screen.addEventListener("change", notify);
      return () => screen.removeEventListener("change", notify);
    },
    () => matchMedia(WIDE).matches,
    () => false,
  );
