"use client";

import { Button, CopyButton, Dialog, Notice } from "@/components/ui";

/** تظهر الكلمة مرة واحدة، فلا تُغلق النافذة بضغطة خارجها */
export function PasswordDialog({
  name,
  phone,
  password,
  afterwards,
  onClose,
}: {
  name: string;
  /** الرقم الذي يدخل به */
  phone: string;
  password: string;
  /** ما بقي عليه بعد أن يختار كلمته */
  afterwards?: string | undefined;
  onClose: () => void;
}) {
  return (
    <Dialog
      title="كلمة السر المؤقتة"
      description={`سلّمها إلى ${name} بنفسك.`}
      dismissable={false}
      onClose={onClose}
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3 rounded-control bg-sand p-4">
          <code dir="ltr" className="text-xl font-semibold tracking-wide">
            {password}
          </code>
          <CopyButton text={password} />
        </div>
        <Notice tone="warn">
          لا تظهر مرة ثانية. عند أول دخول برقم <bdi dir="ltr">{phone}</bdi> يختار كلمة سر خاصة به
          {afterwards && `، ${afterwards}`}.
        </Notice>
        <Button onClick={onClose}>سلّمتها، إغلاق</Button>
      </div>
    </Dialog>
  );
}
