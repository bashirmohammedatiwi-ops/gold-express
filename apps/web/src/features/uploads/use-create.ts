import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { api, RequestError } from "@/lib/api";
import { meQuery, useMe } from "@/lib/queries";
import { uploadScopeOf, useUploadScope } from "@/lib/upload-queries";

interface Progress {
  created: number;
  left: number;
}

/** كل طلب دفعة مستقلة. لا نبدأ دفعة جديدة بعد مغادرة الملف أو تبدّل العمل. */
export function useCreate(id: number, onBlocked: () => void) {
  const client = useQueryClient();
  const scope = useUploadScope();
  const expectedUserId = useMe().id;
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const active = () =>
    live.current && uploadScopeOf(client.getQueryData(meQuery.queryKey)) === scope;
  const [progress, setProgress] = useState<Progress>();
  const mutationKey = ["upload-create", id];
  const mutation = useMutation({
    mutationKey,
    retry: false,
    networkMode: "always",
    mutationFn: async (reviewVersion: string | false) => {
      let previous: Progress | undefined;
      while (active()) {
        const now: Progress = await api<Progress>(`/shipment-uploads/${id}/create`, {
          method: "POST",
          // الموافقة تخص النسخة المعروضة وحدها. الأسطر التي تصبح متشابهة أثناء الإنشاء تحتاج مراجعة أخرى.
          body: {
            expectedUserId,
            ...(!previous && reviewVersion
              ? { withDoubtful: true, expectedReviewVersion: reviewVersion }
              : { withDoubtful: false }),
          },
        });
        if (!active()) return;
        if (
          previous &&
          now.left > 0 &&
          now.left >= previous.left &&
          now.created <= previous.created
        )
          throw new Error("لم تتقدّم الدفعة. راجع حالة الملف قبل المتابعة.");
        setProgress(now);
        if (!now.left) return;
        previous = now;
      }
    },
    onSettled: async (_data, error) => {
      if (active()) setProgress(undefined);
      // حتى عند انقطاع الرد قد تكون بعض الأسطر أُنشئت. نقرأ الملف وأسطره فقط ونعلّم بقية القوائم للتحديث عند فتحها.
      await client.invalidateQueries({
        refetchType: "none",
        predicate: ({ queryKey }) => queryKey[0] !== "me",
      });
      if (!active()) return;
      if (
        error instanceof RequestError &&
        (error.code === "work_changed" || error.status === 401 || error.status === 403)
      ) {
        onBlocked();
        return;
      }
      await client.refetchQueries({
        type: "active",
        predicate: ({ queryKey: key }) =>
          key.at(-1) === scope &&
          ((key[0] === "shipment-upload" && key[1] === id) ||
            key[0] === `shipment-uploads/${id}/lines`),
      });
    },
  });
  const mutate = (reviewVersion: string | false) => {
    if (active() && !client.isMutating({ mutationKey })) mutation.mutate(reviewVersion);
  };
  return { create: { ...mutation, mutate }, progress };
}
