"use client";

import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { RequestError } from "@/lib/api";

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => {
    // تبدّل فرعه من نافذة ثانية: نسأل من هو الآن، ثم يقال له ذلك (features/session/work-bar.tsx)
    const askWork = (error: Error) => {
      if (error instanceof RequestError && error.code === "work_changed") {
        void made.invalidateQueries({ queryKey: ["me"] });
      }
    };
    const made = new QueryClient({
      queryCache: new QueryCache({
        onError(error, query) {
          askWork(error);
          // رفض قراءة هذا النطاق يلغي آخر نسخة حتى لا تستعاد إذا انقطع الاتصال بعد الرفض.
          if (
            ["overview", "store-work", "dispatch", "courier-rows"].includes(
              String(query.queryKey[0]),
            ) &&
            error instanceof RequestError &&
            (error.status === 401 ||
              error.status === 403 ||
              error.status === 404 ||
              error.code === "work_changed")
          ) {
            query.setState({ data: undefined, dataUpdatedAt: 0 });
          }
        },
      }),
      mutationCache: new MutationCache({ onError: askWork }),
      defaultOptions: {
        queries: {
          // بلا شبكة يفشل الطلب ويُقال ذلك، بدل أن يبقى «جارٍ التحميل» بلا نهاية
          networkMode: "always",
          staleTime: 15_000,
          retry: (count, error) =>
            count < 2 &&
            !(error instanceof RequestError && error.status >= 400 && error.status < 500),
        },
        // ما ضغطه أحد لا يُنفذ وحده بعد أن تعود الشبكة، فقد يكون فعله مرة ثانية بيده
        mutations: { networkMode: "always" },
      },
    });
    return made;
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
