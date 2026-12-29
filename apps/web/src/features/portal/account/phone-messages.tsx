"use client";

import { queryOptions, useQuery } from "@tanstack/react-query";
import { Button, FormError, Panel, PanelTitle } from "@/components/ui";
import { useSave } from "@/lib/queries";
import { own, send } from "../api";

const PATH = "/phone-messages";
const messagesQuery = queryOptions({
  queryKey: ["own-phone-messages"],
  queryFn: () => own<{ isStopped: boolean }>(PATH),
});

/** إعلاناتنا على هاتف صاحب الحساب. لا تظهر ورسائل الهاتف مطفأة، فجوابها 404 */
export function PhoneMessages() {
  const { data } = useQuery(messagesQuery);
  const save = useSave((stop: boolean) => send(PATH, { stop }, "PUT"));
  if (!data) return null;
  return (
    <Panel>
      <PanelTitle
        aside={
          <Button
            variant="secondary"
            busy={save.isPending}
            onClick={() => save.mutate(!data.isStopped)}
          >
            {data.isStopped ? "أعدها إلى هاتفي" : "أوقفها عن هاتفي"}
          </Button>
        }
      >
        إعلاناتنا على هاتفك
      </PanelTitle>
      <p role="status" className="px-5 pb-5 text-muted">
        {data.isStopped
          ? "لا نرسل إليك رسائل. تقرأ إعلاناتنا في «التنبيهات»، ورمز الدخول يصلك إذا طلبته."
          : "نرسل المهم منها رسالة إلى هاتفك، وكلها في «التنبيهات»."}
      </p>
      <FormError error={save.error} />
    </Panel>
  );
}
