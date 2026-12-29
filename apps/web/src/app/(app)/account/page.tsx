"use client";

import { AUDIT_ACTIONS } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { useState } from "react";
import { Page } from "@/components/page";
import {
  Badge,
  Button,
  ButtonLink,
  Dialog,
  FormError,
  ListState,
  Notice,
  Panel,
  PanelTitle,
} from "@/components/ui";
import { ChangePasswordForm } from "@/features/session/change-password-form";
import { MfaSetup } from "@/features/session/mfa-setup";
import { SignOutButton } from "@/features/session/sign-out-button";
import { api } from "@/lib/api";
import { describeDevice, formatDateTime } from "@/lib/format";
import { securityQuery, sessionsQuery, useMe, useSave } from "@/lib/queries";

export default function AccountPage() {
  const me = useMe();
  const sessions = useQuery(sessionsQuery);
  const security = useQuery(securityQuery);
  const [dialog, setDialog] = useState<"password" | "mfa">();
  const [passwordChanged, setPasswordChanged] = useState(false);
  const revoke = useSave((id: string) => api(`/auth/sessions/${id}`, { method: "DELETE" }));
  const refresh = useSave(async () => {});

  return (
    <Page
      search={false}
      title="حسابي"
      description={`${me.fullName}، ${me.roleLabel}، ${me.branchName ?? me.regionName ?? "الشركة كلها"}`}
      actions={
        <SignOutButton>
          <LogOut aria-hidden className="size-4" />
          خروج
        </SignOutButton>
      }
    >
      <div className="grid items-start gap-4.5 xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4.5">
          <Panel className="divide-y divide-line">
            <div className="flex flex-wrap items-center justify-between gap-3 p-5">
              <div>
                <h2 className="font-bold">ملفاتي</h2>
                <p className="text-sm text-muted">ما طلبت تنزيله ولم يخرج في لحظته.</p>
              </div>
              <ButtonLink href="/files">افتحها</ButtonLink>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 p-5">
              <div>
                <h2 className="font-bold">كلمة السر</h2>
                <p className="text-sm text-muted">تغييرها يخرجك من كل الأجهزة الأخرى.</p>
              </div>
              <Button variant="secondary" onClick={() => setDialog("password")}>
                تغيير
              </Button>
              {passwordChanged && (
                <div className="w-full">
                  <Notice tone="good">تغيرت كلمة السر.</Notice>
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 p-5">
              <div>
                <h2 className="font-bold">التحقق بخطوتين</h2>
                <p className="text-sm text-muted">
                  رمز من هاتفك عند كل دخول، يحميك إذا تسربت الكلمة.
                </p>
              </div>
              {me.mfaEnabled ? (
                <Badge tone="good">مفعّل</Badge>
              ) : (
                <Button variant="secondary" onClick={() => setDialog("mfa")}>
                  تفعيل
                </Button>
              )}
            </div>
          </Panel>
          <Panel>
            <h2 className="border-b border-line px-5 py-4 font-bold">الأجهزة الداخلة بحسابك</h2>
            <ul className="divide-y divide-line">
              {sessions.data?.map((session) => (
                <li
                  key={session.id}
                  className="flex items-center justify-between gap-4 px-5 py-4 text-sm"
                >
                  <div>
                    <p className="font-semibold">
                      <bdi>{describeDevice(session.userAgent)}</bdi>
                    </p>
                    <p className="text-xs text-muted">
                      آخر نشاط {formatDateTime(session.lastSeenAt)}
                      {session.ip && (
                        <>
                          {"، "}
                          <bdi dir="ltr">{session.ip}</bdi>
                        </>
                      )}
                    </p>
                  </div>
                  {session.current ? (
                    <Badge tone="good">هذا الجهاز</Badge>
                  ) : (
                    <Button
                      variant="danger"
                      busy={revoke.isPending && revoke.variables === session.id}
                      onClick={() => revoke.mutate(session.id)}
                    >
                      إخراج
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            <FormError error={revoke.error} />
            <ListState query={sessions} empty={false} emptyText="" />
          </Panel>
        </div>
        <Panel>
          <PanelTitle
            aside={
              <span className="text-xs text-muted">
                آخر 30 يوماً. إذا لم تكن أنت، غيّر كلمتك وأخبر مديرك
              </span>
            }
          >
            ما جرى على أمان حسابك
          </PanelTitle>
          <ul className="divide-y divide-line">
            {security.data?.map((event) => (
              <li key={event.id} className="flex flex-wrap justify-between gap-x-4 px-5 py-3.5">
                <span>
                  {AUDIT_ACTIONS[event.action]}
                  {event.actorName &&
                    event.actorName !== me.fullName &&
                    `، نفذه ${event.actorName}`}
                </span>
                <span className="text-xs text-muted">
                  {formatDateTime(event.at)}
                  {event.ip && (
                    <>
                      {"، "}
                      <bdi dir="ltr">{event.ip}</bdi>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
          <ListState
            query={security}
            empty={security.data?.length === 0}
            emptyText="لا محاولات فاشلة ولا إعادة ضبط."
          />
        </Panel>
      </div>
      {dialog === "password" && (
        <Dialog title="تغيير كلمة السر" onClose={() => setDialog(undefined)}>
          <ChangePasswordForm
            onDone={() => {
              setDialog(undefined);
              setPasswordChanged(true);
              refresh.mutate(undefined);
            }}
          />
        </Dialog>
      )}
      {dialog === "mfa" && (
        <Dialog
          title="تفعيل التحقق بخطوتين"
          dismissable={false}
          onClose={() => setDialog(undefined)}
        >
          <MfaSetup
            askPassword
            onDone={() => {
              setDialog(undefined);
              refresh.mutate(undefined);
            }}
          />
          <Button variant="quiet" className="mt-3 w-full" onClick={() => setDialog(undefined)}>
            إغلاق
          </Button>
        </Dialog>
      )}
    </Page>
  );
}
