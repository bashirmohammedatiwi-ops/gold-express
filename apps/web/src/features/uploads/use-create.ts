import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api";

interface Progress {
  created: number;
  left: number;
}

/** يُنشأ الملف على دفعات. الانقطاع في الوسط لا يكرر شيئاً، والضغطة التالية تكمل ما بقي */
export function useCreate(id: number) {
  const client = useQueryClient();
  const [progress, setProgress] = useState<Progress>();
  const create = useMutation({
    mutationFn: async (withDoubtful: boolean) => {
      const next = (agrees: boolean) =>
        api<Progress>(`/shipment-uploads/${id}/create`, {
          method: "POST",
          body: { withDoubtful: agrees },
        });
      let now = await next(withDoubtful);
      setProgress(now);
      while (now.left > 0) {
        now = await next(false);
        setProgress(now);
      }
    },
    onSettled: () => {
      setProgress(undefined);
      return client.invalidateQueries();
    },
  });
  return { create, progress };
}
