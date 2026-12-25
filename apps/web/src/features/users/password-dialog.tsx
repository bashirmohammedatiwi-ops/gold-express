"use client";

import type { UserWithPassword } from "@dahab/shared";
import { Button, CopyButton, Dialog, Notice } from "@/components/ui";

/** تظهر الكلمة مرة واحدة، فلا تُغلق النافذة بضغطة خارجها */
export function PasswordDialog({
  issued,
  onClose,
}: {
  issued: UserWithPassword;
  onClose: () => void;
}) {
  const { user, temporaryPassword } = issued;
  return (
    <Dialog
      title="كلمة السر المؤقتة"
      description={`سلّمها إلى ${user.fullName} بنفسك.`}
      dismissable={false}
      onClose={onClose}
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3 rounded-control bg-sand p-4">
          <code dir="ltr" className="text-xl font-semibold tracking-wide">
            {temporaryPassword}
          </code>
          <CopyButton text={temporaryPassword} />
        </div>
        <Notice tone="warn">
          لا تظهر مرة ثانية. عند أول دخول برقم <bdi dir="ltr">{user.phone}</bdi> يختار كلمة سر خاصة
          به
          {user.requiresMfa ? "، ثم يفعّل التحقق بخطوتين" : ""}.
        </Notice>
        <Button onClick={onClose}>سلّمتها، إغلاق</Button>
      </div>
    </Dialog>
  );
}
