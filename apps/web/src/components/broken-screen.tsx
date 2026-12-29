"use client";

import { TriangleAlert } from "lucide-react";
import { Button, ButtonLink, Panel, StateNote } from "./ui";

/** خطأ في الشاشة نفسها، لا في الشبكة. القائمة تبقى حولها، فلا يعلق فيها من فتحها */
export default function BrokenScreen({ reset }: { reset: () => void }) {
  return (
    <div className="grid min-h-[70dvh] place-items-center p-4">
      <Panel className="w-full max-w-lg">
        <StateNote
          icon={TriangleAlert}
          title="توقفت هذه الشاشة عن العمل"
          detail="ما حفظته محفوظ. افتحها مرة ثانية، وإذا تكرر ذلك فأخبر الدعم باسم الشاشة وما ضغطته."
          isAlert
        >
          <div className="flex flex-wrap justify-center gap-2.5">
            <Button onClick={reset}>افتحها مرة ثانية</Button>
            <ButtonLink href="/">إلى الرئيسية</ButtonLink>
          </div>
        </StateNote>
      </Panel>
    </div>
  );
}
