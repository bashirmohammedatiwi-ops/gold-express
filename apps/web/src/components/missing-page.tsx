"use client";

import { SearchX } from "lucide-react";
import { ButtonLink, Panel, StateNote } from "./ui";

/** رابط خطأ أو قديم. يصل إليها الموظف ومن أُرسل له رابط تتبع ناقص */
export const MissingPage = () => (
  <div className="grid min-h-[70dvh] place-items-center p-4">
    <h1 className="sr-only">صفحة غير موجودة</h1>
    <Panel className="w-full max-w-lg">
      <StateNote
        icon={SearchX}
        title="لا صفحة بهذا الرابط"
        detail="ربما نقص منه حرف حين نُسخ. افتحه من الرسالة نفسها، أو ابدأ من الرئيسية."
      >
        <ButtonLink href="/">إلى الرئيسية</ButtonLink>
      </StateNote>
    </Panel>
  </div>
);
