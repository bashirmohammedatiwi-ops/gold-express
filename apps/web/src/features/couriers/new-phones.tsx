"use client";

import { can, type DeviceRequest, describeDevice, type UserWithPassword } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useState } from "react";
import { PasswordDialog } from "@/components/password-dialog";
import { Button, FormError, Panel, PanelTitle } from "@/components/ui";
import { Lines } from "@/components/ui/work";
import { api } from "@/lib/api";
import { formatMoment } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";
import { deviceRequestsQuery } from "@/lib/work-queries";

/** مندوب دخل من هاتف جديد وهو أمام مديره. لا جواب وحده بمرور الوقت */
export function NewPhones(where: { branchId: number } | { courierId: string }) {
  const mayDecide = can(useMe(), "users.write");
  const { data = [] } = useQuery({ ...deviceRequestsQuery(where), enabled: mayDecide });
  // تبقى نافذة الكلمة بعد أن يخرج الهاتف المرفوض من القائمة
  const [refused, setRefused] = useState<DeviceRequest>();
  return (
    <>
      {data.map((request) => (
        <NewPhone key={request.id} request={request} onRefused={() => setRefused(request)} />
      ))}
      {refused && <AfterRefusal request={refused} onClose={() => setRefused(undefined)} />}
    </>
  );
}

function NewPhone({ request, onRefused }: { request: DeviceRequest; onRefused: () => void }) {
  const { id, courierName, askedAt, userAgent, before } = request;
  const decide = useSave(async (approve: boolean) => {
    await api(`/device-requests/${id}/decision`, { method: "POST", body: { approve } });
    // قبل أن تُحدّث القائمة فيختفي هذا السطر ومعه ما بعده
    if (!approve) onRefused();
  });
  return (
    <Panel waiting>
      <PanelTitle>هاتف جديد لـ{courierName}. هل هو أمامك الآن؟</PanelTitle>
      <div className="flex max-w-xl flex-col gap-4 px-5 pb-5">
        <p className="text-muted">
          دخل من هاتف جديد {formatMoment(askedAt)} بكلمة سره. لا تظهر له شحناته قبل موافقتك.
        </p>
        <Lines
          items={[
            ["الهاتف الجديد", describeDevice(userAgent)],
            [
              "هاتفه السابق",
              before
                ? `${describeDevice(before.userAgent)}، آخر عمل ${formatMoment(before.lastSeenAt)}`
                : "هذا أول هاتف له",
            ],
          ]}
        />
        <div className="flex flex-wrap gap-2.5">
          <Button
            variant="gold"
            busy={decide.isPending && decide.variables}
            disabled={decide.isPending}
            onClick={() => decide.mutate(true)}
          >
            <Check aria-hidden className="size-4.5" />
            نعم، هذا هاتفه
          </Button>
          <Button
            variant="danger"
            busy={decide.isPending && !decide.variables}
            disabled={decide.isPending}
            onClick={() => decide.mutate(false)}
          >
            ليس هو
          </Button>
        </div>
        <FormError error={decide.error} />
      </div>
    </Panel>
  );
}

/** من دخل من هاتف مرفوض يعرف كلمته، فتتبدل */
function AfterRefusal({ request, onClose }: { request: DeviceRequest; onClose: () => void }) {
  const reset = useSave(() =>
    api<UserWithPassword>(`/users/${request.courierId}/reset-password`, { method: "POST" }),
  );
  if (reset.data) {
    const { user, temporaryPassword } = reset.data;
    return (
      <PasswordDialog
        {...{ name: user.fullName, phone: user.phone, password: temporaryPassword, onClose }}
      />
    );
  }
  return (
    <Panel waiting>
      <PanelTitle>لم يُفتح شيء في ذلك الهاتف</PanelTitle>
      <div className="flex flex-col gap-4 px-5 pb-5">
        <p>
          من دخل منه يعرف كلمة سر {request.courierName}. أعطه كلمة مؤقتة عندما يحضر، ويخرج بها من كل
          أجهزته.
        </p>
        <div className="flex flex-wrap gap-2.5">
          <Button busy={reset.isPending} onClick={() => reset.mutate(undefined)}>
            أعطه كلمة مؤقتة
          </Button>
          <Button variant="quiet" onClick={onClose}>
            لاحقاً
          </Button>
        </div>
        <FormError error={reset.error} />
      </div>
    </Panel>
  );
}
