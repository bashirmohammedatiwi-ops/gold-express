import { TextField } from "@/components/ui";

/** رمز تطبيق المصادقة */
export function CodeField({ error, hint }: { error?: string | undefined; hint?: string }) {
  return (
    <TextField
      label="الرمز"
      name="code"
      dir="ltr"
      autoComplete="one-time-code"
      placeholder="123456"
      required
      autoFocus
      error={error}
      hint={hint}
    />
  );
}
