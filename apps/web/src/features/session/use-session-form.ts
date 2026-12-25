import { useMutation } from "@tanstack/react-query";
import type { FormEvent } from "react";
import { fieldErrors } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";

/** يربط نموذجاً بمسار في السيرفر ويرسل حقوله كما هي */
export function useSessionForm(path: string, onDone: () => void) {
  const mutation = useMutation({
    mutationFn: (body: Record<string, string>) => api(path, { method: "POST", body }),
    onSuccess: onDone,
  });
  const onSubmit = (event: FormEvent<HTMLFormElement>) => mutation.mutate(formObject(event));
  return { mutation, onSubmit, errors: fieldErrors(mutation.error) };
}
