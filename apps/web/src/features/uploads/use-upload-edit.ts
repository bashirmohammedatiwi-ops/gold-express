import type { StaffUpload } from "@dahab/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { api, RequestError } from "@/lib/api";
import { meQuery, useMe } from "@/lib/queries";
import { forgetSaved } from "@/lib/unsaved";
import { uploadScopeOf, useUploadScope } from "@/lib/upload-queries";

export const UploadEditing = createContext<{
  editing: boolean;
  setEditing: (editing: boolean) => void;
  setBlocked: (blocked: boolean) => void;
} | null>(null);

type Edit = { path: string; method: "PATCH" | "PUT"; body: object };
export function useUploadEdit(id: number, form = true) {
  const client = useQueryClient();
  const editor = useContext(UploadEditing);
  const setEditing = editor?.setEditing;
  const scope = useUploadScope();
  const expectedUserId = useMe().id;
  const key = ["shipment-upload", id, scope];
  const mutationKey = ["upload-edit", id];
  const live = useRef(true);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    live.current = true;
    if (form) {
      setEditing?.(true);
      void client.cancelQueries({ queryKey: ["shipment-upload", id, scope] });
    }
    return () => {
      live.current = false;
      if (form) setEditing?.(false);
    };
  }, [client, form, id, scope, setEditing]);
  const active = () =>
    live.current && uploadScopeOf(client.getQueryData(meQuery.queryKey)) === scope;
  const block = (error: unknown) => {
    if (
      error instanceof RequestError &&
      ([401, 403, 404].includes(error.status) || error.code === "work_changed")
    )
      editor?.setBlocked(true);
  };
  const apply = async (file: StaffUpload, after?: () => void) => {
    const lines = `shipment-uploads/${id}/lines`;
    if (active()) {
      await client.cancelQueries({ queryKey: key });
      await client.cancelQueries({
        predicate: ({ queryKey: k }) => k[0] === lines && k.at(-1) === scope,
      });
    }
    await client.invalidateQueries({
      refetchType: "none",
      predicate: ({ queryKey: k }) =>
        k.at(-1) === scope &&
        (k[0] === lines ||
          k[0] === "shipment-uploads" ||
          (k[0] === "shipment-upload" && k[1] === id)),
    });
    if (!active()) return;
    after?.();
    client.setQueryData(key, file);
    // إذا كان نموذج التصحيح مفتوحاً يستأنف الاستعلام تلقائياً عند إغلاقه.
    await client.refetchQueries(
      { type: "active", predicate: ({ queryKey: k }) => k[0] === lines && k.at(-1) === scope },
      { cancelRefetch: false },
    );
  };
  const mutation = useMutation({
    mutationKey,
    retry: false,
    networkMode: "always",
    mutationFn: async ({ edit }: { edit: Edit; done?: () => void }) => {
      if (!active()) throw new Error("تغيّر نطاق العمل. افتح الملف مجدداً.");
      return api<StaffUpload>(edit.path, {
        method: edit.method,
        body: { ...edit.body, expectedUserId },
      });
    },
    onSuccess: async (file, { done }) =>
      apply(file, () => {
        forgetSaved();
        done?.();
      }),
    onError: block,
  });
  const reload = async () => {
    if (!active() || loading) return false;
    setLoading(true);
    try {
      const file = await api<StaffUpload>(`/shipment-uploads/${id}`);
      if (!active()) return false;
      await apply(file);
      return true;
    } catch (error) {
      block(error);
      return false;
    } finally {
      setLoading(false);
    }
  };
  return {
    ...mutation,
    isPending: mutation.isPending || loading,
    reload,
    mutate: (edit: Edit, options?: { onSuccess?: () => void }) => {
      if (
        active() &&
        !loading &&
        !client.isMutating({ mutationKey }) &&
        !client.isMutating({ mutationKey: ["upload-create", id] })
      )
        mutation.mutate({ edit, done: options?.onSuccess });
    },
  };
}
