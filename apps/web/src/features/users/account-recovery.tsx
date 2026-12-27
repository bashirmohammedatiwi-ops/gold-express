"use client";

import { can, SYSTEM_PERMISSION, type User, type UserWithPassword } from "@dahab/shared";
import { KeyRound, ShieldCheck, Smartphone } from "lucide-react";
import { useState } from "react";
import { PasswordDialog } from "@/components/password-dialog";
import {
  Button,
  ButtonLink,
  FormError,
  IconTile,
  Panel,
  PanelTitle,
  Row,
  Rows,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";

/** دخوله، ومن نسي كلمته أو ضاع هاتفه. كل إجراء يخرجه من أجهزته ويُسجل باسم من نفذه */
export function AccountRecovery({ user }: { user: User }) {
  const me = useMe();
  const [issued, setIssued] = useState<UserWithPassword>();
  const resetPassword = useSave(() =>
    api<UserWithPassword>(`/users/${user.id}/reset-password`, { method: "POST" }),
  );
  const resetMfa = useSave(() => api(`/users/${user.id}/reset-mfa`, { method: "POST" }));
  const mayResetMfa =
    user.manageable && user.mfaEnabled && (can(me, SYSTEM_PERMISSION) || !user.requiresMfa);
  return (
    <Panel>
      <PanelTitle>الدخول والحماية</PanelTitle>
      <Rows>
        <Row
          mark={
            <IconTile
              icon={ShieldCheck}
              tone={user.requiresMfa && !user.mfaEnabled ? "warn" : "brand"}
            />
          }
          title="التحقق بخطوتين"
          detail={mfaState(user)}
          aside={
            mayResetMfa && (
              <Button
                variant="secondary"
                busy={resetMfa.isPending}
                onClick={() => resetMfa.mutate(undefined)}
              >
                ضاع الهاتف
              </Button>
            )
          }
        />
        <Row
          mark={<IconTile icon={Smartphone} tone="brand" />}
          title="آخر دخول"
          detail={user.lastLoginAt ? formatDateTime(user.lastLoginAt) : "لم يدخل بعد"}
          aside={
            can(me, "audit.read") && (
              <ButtonLink href={`/settings/audit?userId=${user.id}`}>نشاطه</ButtonLink>
            )
          }
        />
        {user.manageable && (
          <Row
            mark={<IconTile icon={KeyRound} tone="brand" />}
            title="كلمة السر"
            detail="نسيها؟"
            aside={
              <Button
                variant="secondary"
                busy={resetPassword.isPending}
                onClick={() => resetPassword.mutate(undefined, { onSuccess: setIssued })}
              >
                أصدر مؤقتة
              </Button>
            }
          />
        )}
      </Rows>
      {user.manageable && (
        <p className="px-5 pb-5 text-xs text-muted">
          كل إجراء هنا يخرجه من كل أجهزته، ويراه في حسابه، ويُسجل باسمك.
          {user.requiresMfa &&
            " ولدوره المالي أو الإداري: لا ينفذ شخص واحد الإجراءين معاً، وإعادة ضبط الخطوتين بيد الإدارة العامة."}
        </p>
      )}
      <FormError error={resetPassword.error ?? resetMfa.error} />
      {issued && (
        <PasswordDialog
          name={issued.user.fullName}
          phone={issued.user.phone}
          password={issued.temporaryPassword}
          afterwards={issued.user.requiresMfa ? "ثم يفعّل التحقق بخطوتين" : undefined}
          onClose={() => setIssued(undefined)}
        />
      )}
    </Panel>
  );
}

function mfaState({ mfaEnabled, requiresMfa }: User): string {
  if (mfaEnabled) return "مفعّل";
  return requiresMfa ? "بانتظار إعداده" : "غير مطلوب لدوره";
}
