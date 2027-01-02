"use client";

import type { NewDevice } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { MonitorSmartphone } from "lucide-react";
import { Button, Callout, FormError } from "@/components/ui";
import { formatMoment } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { own, send } from "../api";
import { codeSourceQuery } from "../queries";

/** من عنده جهاز جديد يقف أمام الجهازين معاً، فلا ينتظر نصف دقيقة */
const WHILE_BOTH_ARE_HERE_MS = 5000;

/** الرموز مطفأة: جهاز يعرف كلمته ويطلب الدخول. لا يدخل قبل «نعم، أنا» */
export function NewDevices() {
  const isOff = useQuery(codeSourceQuery).data?.from === "password";
  const { data = [] } = useQuery({
    queryKey: ["merchant-new-devices"],
    queryFn: () => own<NewDevice[]>("/new-devices"),
    enabled: isOff,
    refetchInterval: WHILE_BOTH_ARE_HERE_MS,
  });
  return data.map((device) => <NewDeviceCard key={device.id} device={device} />);
}

function NewDeviceCard({ device: { id, name, askedAt } }: { device: NewDevice }) {
  const decide = useSave((approve: boolean) => send(`/new-devices/${id}/decision`, { approve }));
  return (
    <>
      <Callout
        icon={MonitorSmartphone}
        tone="warn"
        title="جهاز جديد يريد الدخول إلى حسابك. هل هذا أنت؟"
        detail={`${name}، ${formatMoment(askedAt)}. إذا لم تكن أنت فقد عرف غيرك كلمة سرك.`}
        actions={
          <>
            <Button busy={decide.isPending} onClick={() => decide.mutate(true)}>
              نعم، أنا
            </Button>
            <Button
              variant="secondary"
              disabled={decide.isPending}
              onClick={() => decide.mutate(false)}
            >
              لا، امنعه
            </Button>
          </>
        }
      />
      <FormError error={decide.error} />
    </>
  );
}
