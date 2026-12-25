"use client";

import { ROLE_LABELS } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { useState } from "react";
import { ChangePasswordForm, MfaSetup, SignOutButton } from "@/components/sign-in";
import {
  Badge,
  Button,
  Dialog,
  FormError,
  ListState,
  Notice,
  PageHeader,
  Panel,
} from "@/components/ui";
import { api } from "@/lib/api";
import { describeDevice, formatDateTime } from "@/lib/format";
import { sessionsQuery, useMe, useSave } from "@/lib/queries";

export default function AccountPage() {
  const me = useMe();
  const sessions = useQuery(sessionsQuery);
  const [dialog, setDialog] = useState<"password" | "mfa">();
  const [passwordChanged, setPasswordChanged] = useState(false);
  const revoke = useSave((id: string) => api(`/auth/sessions/${id}`, { method: "DELETE" }));
  const refresh = useSave(async () => {});

  return (
    <>
      <PageHeader
        title="حسابي"
        description={`${me.fullName} · ${ROLE_LABELS[me.role]} · ${me.branchName ?? me.regionName ?? "الشركة كلها"}`}
      >
        <SignOutButton>
          <LogOut aria-hidden className="size-4" />
          خروج
        </SignOutButton>
      </PageHeader>
      <div className="flex flex-col gap-6">
        <Panel className="divide-y divide-line">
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
                  <p className="font-medium">
                    <bdi>{describeDevice(session.userAgent)}</bdi>
                  </p>
                  <p className="text-xs text-muted">
                    آخر نشاط {formatDateTime(session.lastSeenAt)}
                    {session.ip && (
                      <>
                        {" · "}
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
    </>
  );
}
