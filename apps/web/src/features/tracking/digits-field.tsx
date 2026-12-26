import { TextField } from "@/components/ui";

/** يؤكد أن من يكتب هو صاحب الهاتف الذي طُلبت به */
export const DigitsField = ({ error }: { error: string | undefined }) => (
  <TextField
    label="آخر 4 أرقام من هاتفك"
    hint="الهاتف الذي طلبت به الشحنة"
    error={error}
    name="digits"
    required
    dir="ltr"
    inputMode="numeric"
    autoComplete="off"
    minLength={4}
    maxLength={4}
    className="h-14! text-2xl! tracking-[0.3em]"
  />
);
