"use client";

import { JOBS, type MemberMe } from "@dahab/shared";
import { MailOpen, Store } from "lucide-react";
import {
  Badge,
  Button,
  FormError,
  IconTile,
  Notice,
  Panel,
  Row,
  Rows,
  StateNote,
} from "@/components/ui";
import { EntryFrame } from "@/features/session/entry-frame";
import { SignOutButton } from "@/features/session/sign-out-button";
import { api } from "@/lib/api";
import { formatMoment } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { LOGOUT } from "../shell/member-bar";
import { MOTTO } from "./motto";

/** من له أكثر من تاجر، ومن وصلته دعوة لم يقبلها بعد */
export const ChoosePlace = ({ me }: { me: MemberMe }) => (
  <EntryFrame title="أين تعمل الآن؟" text="تستطيع أن تبدّل لاحقاً من «حسابي»." motto={MOTTO}>
    <Places me={me} />
    <SignOutButton path={LOGOUT} className="self-center">
      الدخول بحساب آخر
    </SignOutButton>
  </EntryFrame>
);

/** المتاجر التي يعمل فيها، ودعواته. المفتوح الآن معلَّم */
export function Places({ me }: { me: MemberMe }) {
  const enter = useSave(({ path, memberId }: { path: string; memberId: number }) =>
    api(`/merchant-app/${path}`, { method: "POST", body: { memberId } }),
  );
  if (me.places.length + me.invites.length === 0) {
    return (
      <Panel>
        <StateNote
          icon={Store}
          title="حسابك ليس في أي متجر الآن"
          detail="إذا كنت تعمل عند تاجر فاطلب منه أن يضيفك من «الفريق» برقمك هذا."
        />
      </Panel>
    );
  }
  return (
    <Panel>
      <Rows>
        {me.invites.map(({ memberId, merchantName, job, endsAt }) => (
          <Row
            key={memberId}
            mark={<IconTile icon={MailOpen} tone="warn" />}
            title={merchantName}
            detail={`دعوة: ${JOBS[job].label}. تنتهي ${formatMoment(endsAt)}`}
            aside={
              <Button
                busy={enter.isPending}
                onClick={() => enter.mutate({ path: "invites/accept", memberId })}
              >
                اقبل
              </Button>
            }
          />
        ))}
        {me.places.map(({ memberId, merchantName, job }) => (
          <Row
            key={memberId}
            mark={<IconTile icon={Store} tone="brand" />}
            title={merchantName}
            detail={JOBS[job].label}
            aside={
              me.current?.memberId === memberId ? (
                <Badge tone="good">مفتوح الآن</Badge>
              ) : (
                <Button
                  variant="secondary"
                  busy={enter.isPending}
                  onClick={() => enter.mutate({ path: "place", memberId })}
                >
                  افتحه
                </Button>
              )
            }
          />
        ))}
      </Rows>
      {enter.error && (
        <div className="p-4">
          <FormError error={enter.error} />
        </div>
      )}
      {me.invites.length > 0 && (
        <div className="px-4 pb-4">
          <Notice tone="neutral">اقبل الدعوة إذا كنت تعرف من أرسلها.</Notice>
        </div>
      )}
    </Panel>
  );
}
