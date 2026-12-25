"use client";

import { can, SYSTEM_PERMISSION, type User, type UserWithPassword } from "@dahab/shared";
import Link from "next/link";
import { Button, FormError, textLink } from "@/components/ui";
import { api } from "@/lib/api";
import { useMe, useSave } from "@/lib/queries";

/** من نسي كلمته أو ضاع هاتفه. كل إجراء يخرجه من أجهزته ويُسجل باسم من نفذه */
export function AccountRecovery({
  user,
  onIssued,
  onDone,
}: {
  user: User;
  onIssued: (issued: UserWithPassword) => void;
  onDone: () => void;
}) {
  const me = useMe();
  const resetPassword = useSave(() =>
    api<UserWithPassword>(`/users/${user.id}/reset-password`, { method: "POST" }),
  );
  const resetMfa = useSave(() => api(`/users/${user.id}/reset-mfa`, { method: "POST" }));
  return (
    <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-line pt-5">
      <Button
        variant="secondary"
        busy={resetPassword.isPending}
        onClick={() => resetPassword.mutate(undefined, { onSuccess: onIssued })}
      >
        إصدار كلمة سر مؤقتة
      </Button>
      {user.mfaEnabled && (can(me, SYSTEM_PERMISSION) || !user.requiresMfa) && (
        <Button
          variant="danger"
          busy={resetMfa.isPending}
          onClick={() => resetMfa.mutate(undefined, { onSuccess: onDone })}
        >
          ضاع هاتفه: أعد ضبط الخطوتين
        </Button>
      )}
      {can(me, "audit.read") && (
        <Link href={`/settings/audit?userId=${user.id}`} className={textLink}>
          نشاطه
        </Link>
      )}
      <p className="w-full text-xs text-muted">
        الإجراء يخرجه من كل أجهزته، ويراه في حسابه، ويُسجل باسمك.
        {user.requiresMfa &&
          " ولدوره المالي أو الإداري: لا ينفذ شخص واحد الإجراءين معاً، وإعادة ضبط الخطوتين بيد الإدارة العامة."}
      </p>
      <div className="w-full">
        <FormError error={resetPassword.error ?? resetMfa.error} />
      </div>
    </div>
  );
}
